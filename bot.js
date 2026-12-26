const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { Client, GatewayIntentBits, ChannelType } = require('discord.js');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT) || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN || 'MTUzMzQ2NDM2ODI4Nzg0MjQ3Ng.GSISjv.laq3zOJkAot8MYwvmcDGEz9pR5e94Pq6rYrY0w';

const candidateHtmlPaths = [
    path.join(__dirname, 'public', 'index.html'),
    path.join(__dirname, 'index.html'),
    path.join(__dirname, 'public', 'panel.html'),
    path.join(__dirname, 'panel.html')
];
const htmlPath = candidateHtmlPaths.find(p => fs.existsSync(p));

if (fs.existsSync(path.join(__dirname, 'public'))) {
    app.use(express.static(path.join(__dirname, 'public')));
}
app.use(express.static(__dirname));

app.get('/', (req, res) => {
    if (!htmlPath) return res.status(404).send('index.html tidak ditemukan.');
    res.sendFile(htmlPath);
});

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages
    ]
});

let lastError = null;

client.once('clientReady', () => {
    lastError = null;
    console.log(`✅ Bot aktif sebagai ${client.user.tag}`);
});

client.on('error', (err) => {
    lastError = err.message;
    console.error('❌ Discord error:', err.message);
});

app.get('/api/guilds', (req, res) => {
    if (!client.isReady() || !client.user) {
        return res.status(503).json({
            online: false,
            error: lastError || 'Bot belum siap',
            bot: null,
            guilds: []
        });
    }

    const guilds = client.guilds.cache.map(guild => {
        const textChannels = guild.channels.cache
            .filter(ch => ch.type === ChannelType.GuildText)
            .sort((a, b) => a.rawPosition - b.rawPosition);

        const categoryMap = new Map();
        const uncategorized = [];

        for (const ch of textChannels.values()) {
            if (ch.parent && ch.parent.type === ChannelType.GuildCategory) {
                if (!categoryMap.has(ch.parent.id)) {
                    categoryMap.set(ch.parent.id, {
                        id: ch.parent.id,
                        name: ch.parent.name,
                        position: ch.parent.rawPosition,
                        channels: []
                    });
                }
                categoryMap.get(ch.parent.id).channels.push({ id: ch.id, name: ch.name });
            } else {
                uncategorized.push({ id: ch.id, name: ch.name });
            }
        }

        const categories = Array.from(categoryMap.values())
            .sort((a, b) => a.position - b.position)
            .map(({ id, name, channels }) => ({ id, name, channels }));

        return {
            id: guild.id,
            name: guild.name,
            icon: guild.iconURL({ extension: 'png', size: 128 }),
            uncategorized,
            categories
        };
    });

    res.json({
        online: true,
        bot: {
            username: client.user.username,
            avatar: client.user.displayAvatarURL({ extension: 'png', size: 128 })
        },
        guilds
    });
});

app.post('/api/send', async (req, res) => {
    const { guildId, channelId, message, embedTitle, embedDesc, embedColor } = req.body;

    if (!client.isReady()) {
        return res.status(503).json({ success: false, error: 'Bot belum online' });
    }

    try {
        const guild = await client.guilds.fetch(guildId);
        const channel = await guild.channels.fetch(channelId);
        const members = await guild.members.fetch();
        const roles = await guild.roles.fetch();

        let formattedMessage = message || '';
        formattedMessage = formattedMessage.replace(/@([a-zA-Z0-9_.-]+)/g, (match, name) => {
            const lowerName = name.toLowerCase();
            const foundMember = members.find(m =>
                m.user.username.toLowerCase() === lowerName ||
                (m.nickname && m.nickname.toLowerCase() === lowerName)
            );
            if (foundMember) return `<@${foundMember.id}>`;

            const foundRole = roles.find(r => r.name.toLowerCase() === lowerName);
            if (foundRole) return `<@&${foundRole.id}>`;

            return match;
        });

        const payload = {};
        if (formattedMessage.trim() !== '') payload.content = formattedMessage;

        if ((embedTitle && embedTitle.trim() !== '') || (embedDesc && embedDesc.trim() !== '')) {
            payload.embeds = [{
                title: embedTitle || undefined,
                description: embedDesc || undefined,
                color: parseInt((embedColor || '#5865f2').replace('#', ''), 16)
            }];
        }

        await channel.send(payload);
        res.json({ success: true });
    } catch (error) {
        console.error('❌ Gagal kirim:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

client.login(BOT_TOKEN).catch(err => {
    lastError = err.message;
    console.error('❌ Gagal login:', err.message);
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`🌐 Panel aktif di http://127.0.0.1:${PORT}`);
    console.log(`📄 HTML: ${htmlPath || 'tidak ditemukan'}`);
});
