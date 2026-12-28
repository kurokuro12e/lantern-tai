# 絵から3Dキャラを作る

今いる7体（`models/*.glb`）は、この流れで作った。次に作る予定は**シュキマル**だけで、作者の絵を待っている。

## 流れ
1. 作者の絵を、作者が Tripo の無料プランで立体にする。設定は HD Model、H2.5、2K texture、PBR off、Triangle、15万ポリゴンで、1体25クレジット。**残りは1体分だけなので、シュキマル以外に使わない。** ページを開くたびに H3.5 に戻るので、H2.5 を選び直し、ボタンに25と出ているか見る。書き出し（GLB）は作者がする。
2. 絵と立体を `/tmp/w/in/` に置く。**この2つは公開リポジトリに入れない。**
3. このフォルダの中身を `/tmp/w/` に写し、`js/` に `source/test/core.mjs`（`npm run build` で出来る）を足す。`js/` で `npm install three@0.170.0 gltfpack`。`python3 -m pip install bpy numpy scipy opencv-python-headless pillow`。
4. キャラごとの設定を書く: `s/cfg.py` に1つのまとまり（どこを細かく残すか、色の直し方）、`s/rig_名前.py`（骨の位置）、`game/名前.part`（寸法と動き）。近い体のものを写して始めると早い。鬼武者なら `Oni` / `rig_oni.py` / `oni.part`。`game/mk.sh` の名前の並びにも足す。
5. 作る順: `bash s/allg.sh 名前`（形を軽くして絵を塗る）→ `bash go.sh 名前 "動き:コマ 角度;..." 出力.png`（骨と動きを付けて絵で見る）→ `bash pack.sh 名前`。
6. ゲームに入れる: `bash deliver.sh 名前 リポジトリの場所`。`models/` に入り、`03b_texbodies.js` の新しい版と違いが `/tmp/w/` に出るので、見てから写す。
7. `03_rig.js` の `TEX_KINDS` に `yasha: '名前'` を足し、ボスなら `TEX_LATER` にも足す（選んだときだけ読みこむ）。

## 気をつけること
- 骨の名前はゲームの `BONES` と同じで、初めの回転は全部0。動きは `ANIMS` と同じ名前、長さ、当たる瞬間に合わせる。
- 1体は1万2千〜1万5千三角形、絵は1024px、700KBくらいまで。読めなかったときのために、計算で作る体も残す。
- `s/stretch.py` で、引きのばされた三角形がないか全部の動きで見る。
- 立体の裏側は絵にないので、塗りが荒れやすい。後ろから必ず見る。
- 離れた小さい部品が多い立体（ヒサメがそうだった）は、軽くする前に作り直しが要る（`cfg.py` の `remesh`）。
- 無料プランのモデルは公開扱い、非商用。`AGENTS.md` の9章を読む。

`stage1.py` `stage2.py` `flow.py` `rig_tanuki.py` `js/bake.mjs` `js/donbee.mjs` は、最初のドンベエだけに使った古い版。
