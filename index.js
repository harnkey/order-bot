require("dotenv").config();
const {
  Client,
  GatewayIntentBits,
  Partials,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  PermissionsBitField,
} = require("discord.js");

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  partials: [Partials.Channel],
});

const IDS = {
  staffChannelId: process.env.STAFF_CHANNEL_ID,
  customerRoleId: process.env.CUSTOMER_ROLE_ID,
};

function buildOrderPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("order_start")
      .setLabel("Verify Order")
      .setStyle(ButtonStyle.Primary)
  );

  const embed = new EmbedBuilder()
    .setTitle("Order Verification")
    .setDescription("Click **Verify Order** to submit your Order ID privately.")
    .setColor(0x2b2d31);

  return { embeds: [embed], components: [row] };
}

client.once("ready", () => console.log(`✅ Logged in as ${client.user.tag}`));

client.on("interactionCreate", async (interaction) => {
  try {
    // /orderpanel command
    if (interaction.isChatInputCommand() && interaction.commandName === "orderpanel") {
      if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
        return interaction.reply({ content: "You need **Manage Server** to use this.", ephemeral: true });
      }
      await interaction.reply({ content: "Posted the order panel ✅", ephemeral: true });
      return interaction.channel.send(buildOrderPanel());
    }

    // Button -> modal
    if (interaction.isButton() && interaction.customId === "order_start") {
      const modal = new ModalBuilder().setCustomId("order_modal").setTitle("Submit your Order ID");

      const orderIdInput = new TextInputBuilder()
        .setCustomId("order_id")
        .setLabel("Order ID")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("Example: 12345-ABCDE")
        .setRequired(true)
        .setMaxLength(64);

      modal.addComponents(new ActionRowBuilder().addComponents(orderIdInput));
      return interaction.showModal(modal);
    }

    // Modal submit -> staff channel
    if (interaction.isModalSubmit() && interaction.customId === "order_modal") {
      const orderId = interaction.fields.getTextInputValue("order_id").trim();
      const staffChannel = await client.channels.fetch(IDS.staffChannelId).catch(() => null);

      if (!staffChannel) {
        return interaction.reply({ content: "I can’t find the staff channel. Check STAFF_CHANNEL_ID.", ephemeral: true });
      }

      const reqId = `${interaction.user.id}:${Date.now()}`;

      const staffEmbed = new EmbedBuilder()
        .setTitle("New Order Verification Request")
        .addFields(
          { name: "User", value: `${interaction.user} (\`${interaction.user.tag}\`)` },
          { name: "User ID", value: `\`${interaction.user.id}\``, inline: true },
          { name: "Order ID", value: `\`${orderId}\``, inline: true },
          { name: "Request ID", value: `\`${reqId}\`` }
        )
        .setColor(0x5865f2)
        .setTimestamp();

      const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`order_approve|${reqId}`).setLabel("Approve + Give Role").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`order_deny|${reqId}`).setLabel("Deny").setStyle(ButtonStyle.Danger)
      );

      await staffChannel.send({ embeds: [staffEmbed], components: [buttons] });

      return interaction.reply({ content: "✅ Submitted! Staff will review your Order ID.", ephemeral: true });
    }

    // Staff approve/deny
    if (interaction.isButton() && (interaction.customId.startsWith("order_approve|") || interaction.customId.startsWith("order_deny|"))) {
      if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageRoles)) {
        return interaction.reply({ content: "You need **Manage Roles** to do that.", ephemeral: true });
      }

      const [action] = interaction.customId.split("|");
      const embed = interaction.message.embeds?.[0];
      const userIdField = embed?.fields?.find((f) => f.name === "User ID");
      const userId = userIdField?.value?.replace(/`/g, "");

      if (!userId) return interaction.reply({ content: "Couldn’t read the user ID.", ephemeral: true });

      const member = await interaction.guild.members.fetch(userId).catch(() => null);
      if (!member) return interaction.reply({ content: "User is no longer in the server.", ephemeral: true });

      const disabledRow = new ActionRowBuilder().addComponents(
        ButtonBuilder.from(interaction.message.components[0].components[0]).setDisabled(true),
        ButtonBuilder.from(interaction.message.components[0].components[1]).setDisabled(true)
      );

      if (action === "order_approve") {
        await member.roles.add(IDS.customerRoleId);
        await interaction.update({ content: `✅ Approved by ${interaction.user}. Role given to ${member}.`, components: [disabledRow] });
        await member.send("✅ Your order was approved and you’ve been given access.").catch(() => {});
      } else {
        await interaction.update({ content: `❌ Denied by ${interaction.user}.`, components: [disabledRow] });
        await member.send("❌ Your order verification was denied. Contact staff if needed.").catch(() => {});
      }
    }
  } catch (err) {
    console.error(err);
    const msg =
      String(err).includes("Missing Permissions")
        ? "Role couldn’t be added. Make sure the bot has **Manage Roles** and its role is **above** the role it’s giving."
        : "Something went wrong. Check the console logs.";
    if (interaction.isRepliable()) {
      if (interaction.deferred || interaction.replied) await interaction.followUp({ content: msg, ephemeral: true });
      else await interaction.reply({ content: msg, ephemeral: true });
    }
  }
});

client.login(process.env.TOKEN);