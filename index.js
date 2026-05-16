const { Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder } = require('discord.js');
const { Client: SelfClient } = require('discord.js-selfbot-v13');
const { joinVoiceChannel } = require('@discordjs/voice');
const fs = require('fs');
require('dotenv').config();

const client = new Client({ 
    intents: [
        GatewayIntentBits.Guilds, 
        GatewayIntentBits.GuildMessages, 
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates
    ] 
});

const DB_PATH = './db.json';
const aktifHesaplar = new Map();

const loadDB = () => {
    if (!fs.existsSync(DB_PATH)) {
        fs.writeFileSync(DB_PATH, JSON.stringify({ hesaplar: [] }, null, 2));
        return { hesaplar: [] };
    }
    try {
        const data = fs.readFileSync(DB_PATH, 'utf8');
        if (!data || data.trim() === "") return { hesaplar: [] };
        const parsed = JSON.parse(data);
        return (parsed && parsed.hesaplar) ? parsed : { hesaplar: [] };
    } catch (e) {
        fs.writeFileSync(DB_PATH, JSON.stringify({ hesaplar: [] }, null, 2));
        return { hesaplar: [] };
    }
};

const saveDB = (data) => {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
};

async function seseSok(token, guildId, channelId, interaction = null) {
    const self = new SelfClient({ checkUpdate: false });
    let cevaplandi = false;

    self.on('ready', async () => {
        try {
            const userId = self.user.id;
            const userTag = self.user.tag;

            // 🚀 HER HESABIN ADAPTER MOTORUNU KENDİ SUNUCU ÖNBELLEĞİNDEN ALIYORUZ
            const guild = self.guilds.cache.get(guildId);
            if (!guild) throw new Error("Sunucu bulunamadı! Botun o sunucuda olduğundan emin olun.");

            // Her hesaba özel bağımsız bağlantı oluşturuluyor
            const connection = joinVoiceChannel({
                channelId: channelId,
                guildId: guildId,
                adapterCreator: guild.voiceAdapterCreator, 
                selfMute: false,
                selfDeaf: false
            });

            // Hafızaya her şeyi KENDİNE ÖZEL olarak kaydediyoruz, asla diğer tokenler ezemez
            aktifHesaplar.set(userId, { 
                self: self, 
                tag: userTag, 
                token: token,
                guildId: guildId,
                channelId: channelId,
                connection: connection 
            });

            const db = loadDB();
            const varMi = db.hesaplar.some(h => h.token === token);
            if (!varMi) {
                db.hesaplar.push({ token, guildId, channelId });
                saveDB(db);
            }

            console.log(`✅ [SES BAĞLANTISI] ${userTag} bağımsız olarak sese bağlandı.`);

            if (interaction && !cevaplandi) {
                await interaction.editReply({ content: `✅ **${userTag}** başarıyla sese sokuldu!` });
                cevaplandi = true;
            }

            self.on('voiceStateUpdate', (oldState, newState) => {
                if (oldState.channelId && !newState.channelId && oldState.id === userId) {
                    console.log(`⚠️ [AYRILDI] ${userTag} sesten çıktı.`);
                    aktifHesaplar.delete(userId);
                    try { connection.destroy(); } catch(e){}
                    self.destroy();
                }
            });

        } catch (err) {
            console.log(`❌ Ses motoru hatası [${token.substring(0,10)}...]: ${err.message}`);
            if (interaction && !cevaplandi) {
                await interaction.editReply({ content: `❌ Ses motoru hatası: ${err.message}` });
                cevaplandi = true;
            }
            self.destroy();
        }
    });

    self.login(token).catch(() => {
        if (interaction && !cevaplandi) {
            interaction.editReply({ content: `❌ Geçersiz token!` });
            cevaplandi = true;
        }
    });
}

client.once('ready', () => {
    console.log(`🤖 [ANA BOT] ${client.user.tag} aktif.`);
    const db = loadDB();
    if (db && db.hesaplar && db.hesaplar.length > 0) {
        db.hesaplar.forEach((h, index) => {
            setTimeout(() => {
                seseSok(h.token, h.guildId, h.channelId);
            }, index * 4000); // Discord korumasına takılmamak için araya 4 saniye süre koyduk
        });
    }
});

client.on('messageCreate', async (m) => {
    if (m.author.bot || !m.content.startsWith('.ses-yonetim')) return;
    try {
        const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('db_hesap_ekle').setLabel('Hesap Ekle (Sese Sok)').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('db_liste_cikar').setLabel('Sesten Çıkar & Sil').setStyle(ButtonStyle.Danger)
        );
        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('db_liste_mute').setLabel('Sustur (Mute)').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('db_liste_unmute').setLabel('Sustur Aç').setStyle(ButtonStyle.Secondary)
        );
        const row3 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('db_liste_deaf').setLabel('Sağırlaştır (Deafen)').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('db_liste_undeaf').setLabel('Sağırlaştır Aç').setStyle(ButtonStyle.Secondary)
        );

        const dbVerisi = loadDB();
        const toplamKayitli = (dbVerisi && dbVerisi.hesaplar) ? dbVerisi.hesaplar.length : 0;

        await m.reply({ 
            content: `**GELİŞMİŞ SES AFK SİSTEMİ**\nSeste Aktif: **${aktifHesaplar.size}**`, 
            components: [row1, row2, row3]
        });
    } catch (e) { console.log(e.message); }
});

// Buton Etkileşimi
client.on('interactionCreate', async (i) => {
    if (!i.isButton()) return;
    if (i.customId === 'db_hesap_ekle') {
        const modal = new ModalBuilder().setCustomId('modal_db_ekle').setTitle('Yeni Hesap Ekle');
        modal.addComponents(
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t').setLabel("Hesap Tokeni").setStyle(TextInputStyle.Short)),
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('s').setLabel("Sunucu ID").setStyle(TextInputStyle.Short)),
            new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('k').setLabel("Ses Kanal ID").setStyle(TextInputStyle.Short))
        );
        return await i.showModal(modal);
    }
    if (aktifHesaplar.size === 0) return await i.reply({ content: "⚠️ Seste aktif hesap yok!", ephemeral: true });
    
    const seçenekler = [];
    aktifHesaplar.forEach((veri, userId) => { seçenekler.push({ label: veri.tag, value: `${i.customId}_${userId}` }); });
    const menu = new StringSelectMenuBuilder().setCustomId('db_secim_menusu').setPlaceholder('Hesap seçin...').addOptions(seçenekler);
    await i.reply({ content: "👇 İşlem yapılacak hesabı seçin:", components: [new ActionRowBuilder().addComponents(menu)], ephemeral: true });
});

// Menü İşlemleri (Çakışmalar Tamamen Engellendi)
client.on('interactionCreate', async (i) => {
    if (!i.isStringSelectMenu() || i.customId !== 'db_secim_menusu') return;
    const secilenVeri = i.values[0];
    const parcalar = secilenVeri.split('_');
    const userId = parcalar.pop();
    const eylem = parcalar.join('_');
    const hedefHesap = aktifHesaplar.get(userId);
    
    if (!hedefHesap) return await i.reply({ content: "❌ Hesap aktif değil!", ephemeral: true });

    try {
        const guild = hedefHesap.self.guilds.cache.get(hedefHesap.guildId);
        if (!guild) throw new Error("Hesabın sunucu önbelleğine ulaşılamadı.");
        const adapter = guild.voiceAdapterCreator;

        if (eylem === 'db_liste_cikar') {
            try { hedefHesap.connection.destroy(); } catch(e){}
            const db = loadDB();
            db.hesaplar = db.hesaplar.filter(h => h.token !== hedefHesap.token);
            saveDB(db);
            hedefHesap.self.destroy();
            aktifHesaplar.delete(userId);
            await i.update({ content: `❌ **${hedefHesap.tag}** sesten çıkarıldı ve veritabanından silindi.`, components: [] });
        } 
        else if (eylem === 'db_liste_mute') { 
            joinVoiceChannel({ channelId: hedefHesap.channelId, guildId: hedefHesap.guildId, adapterCreator: adapter, selfMute: true, selfDeaf: false });
            await i.update({ content: `🤫 **${hedefHesap.tag}** başarıyla susturuldu (Mute).`, components: [] }); 
        }
        else if (eylem === 'db_liste_unmute') { 
            joinVoiceChannel({ channelId: hedefHesap.channelId, guildId: hedefHesap.guildId, adapterCreator: adapter, selfMute: false, selfDeaf: false });
            await i.update({ content: `🔊 **${hedefHesap.tag}** susturması kaldırıldı.`, components: [] }); 
        }
        else if (eylem === 'db_liste_deaf') { 
            joinVoiceChannel({ channelId: hedefHesap.channelId, guildId: hedefHesap.guildId, adapterCreator: adapter, selfMute: true, selfDeaf: true });
            await i.update({ content: `🔇 **${hedefHesap.tag}** başarıyla sağırlaştırıldı (Deafen).`, components: [] }); 
        }
        else if (eylem === 'db_liste_undeaf') { 
            joinVoiceChannel({ channelId: hedefHesap.channelId, guildId: hedefHesap.guildId, adapterCreator: adapter, selfMute: false, selfDeaf: false });
            await i.update({ content: `🎧 **${hedefHesap.tag}** kulaklığı tekrar açıldı.`, components: [] }); 
        }
    } catch (err) { await i.update({ content: `❌ Hata: ${err.message}`, components: [] }); }
});

client.on('interactionCreate', async (i) => {
    if (!i.isModalSubmit() || i.customId !== 'modal_db_ekle') return;
    const t = i.fields.getTextInputValue('t');
    const s = i.fields.getTextInputValue('s');
    const k = i.fields.getTextInputValue('k');
    await i.deferReply({ ephemeral: true });
    seseSok(t, s, k, i);
});

client.login(process.env.TOKEN);