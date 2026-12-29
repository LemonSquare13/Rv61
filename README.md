# Blocky Obby
Kailangan ng internet ang players (three.js galing CDN).

**Local:** `npm start`, buksan ang http://localhost:3000 (multiplayer sa iisang Wi-Fi).

**Render:** i-push sa GitHub, tapos sa Render: New > Blueprint > piliin ang repo (multiplayer).

**InfinityFree:** i-upload ang LAMAN ng `public/` sa `htdocs/` (single player lang).

Kapag binago ang `server.js`, patakbuhin ang `node build-offline.js` para ma-update ang InfinityFree version.

## AI Director
Ang buong Mod Menu ay nasa `private/` (hindi nada-download ng ibang player; wala sa offline/InfinityFree). Si BaLiw (Bot sa Debug tab) at ang mga `friend on` ay nasa `private/bots.js`: sa browser ni Marvin sila gumagalaw (walang delay sa kanya). Ipinapasa ng server ang posisyon nila para makita ng lahat.
Pumasok bilang **Marvin** > 🛠️ > 🎬 AI Director. Ang lahat ng utos ay nasa `AI_GUIDE.md`.
Para sa AI na kumokontrol ng browser: `AI.help()`, `await AI.run('walk tv; emote dance')`, `AI.state()`, `AI.stop()`.

## Versioning (laging sundin)
Kasalukuyang bersyon: **v209**

Sa **bawat pagbabago** sa project, gaano man kaliit, bago ibigay ang files:
1. Dagdagan ng 1 ang bersyon (v87 → v88 → v89 ...). Tuloy-tuloy lang, walang inuulit o nilalaktawan.
2. Gawin ito gamit ang `node bump.cjs`: sabay nitong pinapalitan ang title, login screen, ☰ menu, README, at cache sa `sw.js`.
3. Huwag mag-edit ng numero nang isa-isa para hindi magkaiba-iba.
4. Pangalanan ang zip na `blocky-world-vNN.zip` (parehong numero).
