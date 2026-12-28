# 制作の道具

ゲームを動かすのには要りません。曲、効果音、3Dキャラを作り直すとき、画面の写真を撮るときだけ使います。

| 場所 | 用途 | 確かめたこと |
|---|---|---|
| `music/` | 曲を録音なしで音の数字にして測る | 2026年12月28日にここから動かした |
| `sfx/` | 効果音を書き出す、戦いの中での大きさを測る | 同じ日に動かした |
| `pictures/` | ゲームの画面を、スマホの大きさで写真に撮る | 同じ日に動かした |
| `character3d/` | 立体にした絵を、軽くして骨と動きを付ける | 動きのファイルを作る所だけ確かめた。元の絵と立体は公開しないので、ここにはない |
| `opening/` | オープニング映像の元（**作者が止めている**） | ここからは動かしていない |

準備: `cd tools && npm install`、`python3 -m pip install numpy scipy`、Linuxは `libpipewire-0.3` も要る。出したものは `tools/out/` に置く（GitHubには入らない）。

## 曲（`music/`）
正本は `source/vendor/battle-bgm.js`。直すときはその中の楽譜を書きかえる。
- 1つの部分だけ: `cd music && mkdir -p ../out && SEC=1 node render.mjs ../out/w_fan.raw "" w_fan 10`（部分の名前、秒数）。大きさは `an.py` の `lufs`。
- 全部: `secs-boss.sh`（ボス）、`secs-normal.sh`（ふつうの戦い）、`secs.sh`（勝利）。どれも `bash secs.sh ../out/win` のように出す場所を書く。
- 音のぶつかり: `node clash.mjs`。つなぎ目: `node to-boss.mjs`、`node hand.mjs chorus 4.2 ../out/h.raw`。
- 曲の作り: ボスは148拍、ニ短調の和風の音階。ふつうの戦いは同じ速さで、イ音から。勝利は、勝ちどき約8.5秒のあと、126拍の祭りの曲をくり返す。大きさの目安（LUFS）: ボス 約-12、ふつう 約-15、勝利のくり返し 約-15。
- 使う側の決まり: `bgm.toBoss()` は小節の終わりまで待ってからボスの曲へ、`bgm.toWin()` は次の拍で勝ちどきへ。曲と効果音は、同じ AudioContext を使っている。
- 曲を大きく変えたら、入れる前に作者に聞いてもらう。

## 効果音（`sfx/`）
正本は `source/vendor/game-sfx.js`。`synth()` の中の `S` に、音ごとの作り方が1つずつある。`level` が大きさ。鳴らし方の決まりは `RULE`。
- 書き出す: `cd sfx && mkdir -p ../out/sfx && node new.mjs ../out/sfx`
- 本物の戦いの記録で鳴らす: `node fight.mjs trace.json 5 6 ../out/fight.wav`
- 作者の希望は「さりげない音」。今のものは、その希望で作り直した2つめの版。

## 画面の写真（`pictures/`）
```sh
cd source && npm run build && cd ../tools && mkdir -p out
AT=2 node pictures/shot.mjs ../source/dist/standalone out/title "" p,s
```
`p` 390x844、`s` 360x640、`l` 横、`t` タブレット。`JS='...'` で、撮る前にページの中で命令を動かせる（`window.__app` がゲーム）。中は本物のChromiumだが、画面の計算は遅いので、速さは測れない。
