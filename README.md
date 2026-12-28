# ランタン隊

スマホのブラウザで遊べる、オリジナルの4人協力おばけ退治3Dアクションです。

- `index.html` だけで動きます（3D表示は three.js、2台プレイの通信は PeerJS をCDNから読みこみます）。
- 2台プレイ: 1台が「ふたりで遊ぶ」→「ルームを作る」を押し、表示された招待リンクを友だちに送ります。友だちはリンクを開くだけで参加できます。
- `source/` は組み立て前のソースです（`node build.mjs` で `dist/` に出力）。
- ホーム画面のアプリ: タイトルの「アプリ化」から追加の手順と記録の引き継ぎが開きます（`source/src/086_homeapp.js`、`source/pwa/`）。
- 公開: `cd source && node build.mjs && ./publish.sh` のあとコミットします。`index.html`・`sw.js`・`version.json` は必ず一緒に更新します。
