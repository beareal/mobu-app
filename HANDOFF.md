# HANDOFF

このチャットでは「私の指示通りに実装する」だけ。設計の追加・変更・改善提案は不要。既存コードを破壊しないこと。



---

# 実装仕様書：トーク画面離脱時の「モノローグ→トーク再放送」機能

このチャットでは「私の指示通りに実装する」だけ。設計の追加・変更・改善提案は不要。既存コードを破壊しないこと。

## 1. 目的

節目イベント（累計タスク 10/20/30/40）への誘導会話をトーク画面で見ている途中でアプリを閉じたユーザーに対し、**イベント視聴完了まで、アプリを開くたびに必ず**「モノローグ画面 → トーク画面の再放送 → イベント」へ誘導する。

- 全節目（10/20/30/40）を同じルールに乗せる
- 離脱回数・経過時間に関係なく毎回出す（24時間制限・回数制限・永久封印は全て廃止）
- 「どこまで読んでいたか」の記録は不要。**常に会話の最初から決まった型で再放送**する（ユーザー合意済み。気分共有30%・汎用スタンプ返信などの分岐は再放送では省略してよい）
- 再放送の「今すぐ行く」スタンプ（stamp_now.webp）は毎回ユーザーにタップさせる。自動再生しない

## 2. スコープ外（今回実装しない）

- イベント画面（screen-cafe / screen-walking / screen-door / screen-ending）途中離脱の入口。別仕様で後日対応
- 既存 `screen-monologue`（戻るボタン→強制回収フロー、main.js:520-548）のロジック。**別物なので混ぜない・変更しない**
- 40のエピローグポップアップ条件・リセットボタン条件（別件として認識済み）

## 3. 新規記録（localStorage）

- `talkReplayPending`：値はマイルストーン数値文字列（'10'/'20'/'30'/'40'）。トーク画面でアプリを閉じた時点で未解決の節目イベントがある場合にセット
- `talkReplayContext`：JSON文字列。再放送に必要な文面とバリアントを退避（構造は実装者が設計。最低限 milestone, variant, 報告タスク, リアクション文, バナー文等を含む）

### セット条件（visibilitychange の hidden 時、currentScreen==='screen-line'）

対象マイルストーン = `[10,20,30,40]` のうち最小で、以下のいずれかを満たす未解決マイルストーン：
- `getIsInvited(m) && !isEventMilestoneResolved(m)`（招待トーク表示済み）
- `getPreviousTotalTasks() < m && getTotalTasksCompleted() >= m && !isEventMilestoneResolved(m)`（節目をまたいだが招待トーク開始前に閉じた。既存ロジック main.js:837-846 が参考）

※40の「解決済み」判定は `isEndingViewed==='true'`（`isEventMilestoneResolved` が処理済み）

### 解除条件

- 該当マイルストーンが `isEventMilestoneResolved(m)` になった時（イベント完了時に遅延評価でよい）
- 再放送内の stamp_now タップでイベントへ遷移する直前
- 再放送途中で再度アプリを閉じても**維持**（次回も最初から再放送）

### 解除の実装義務

- 解除判定関数（例: `clearTalkReplayIfResolved()`）を定義するだけでは不十分。**必ず呼び出し箇所を実装すること**
- 呼び出し箇所：§4の `maybeShowTalkReplayMonologue()` 冒頭で pending を読む**前**に必ず呼ぶ（遅延評価の実体はここ）。これにより「視聴完了後に pending が残り続けてモノローグが永久に出る」事故を防ぐ
- 関数定義のみで呼び出しゼロの状態で完了報告してはならない

## 4. 表示トリガー（全ルート網羅・最重要）

「アプリを開くたび」なので、以下の**全ての経路**で、他の画面決定より先に `maybeShowTalkReplayMonologue()`（戻り値 boolean、true=モノローグを出した/出すべき）を呼ぶ。関数は logic-router.js に実装し、`clearTalkReplayIfResolved()`（§3）の呼び出しを**関数冒頭**に含める。

### フック位置（コード確認済み）

1. **ウェルカム画面クリック**（main.js:235 の click ハンドラ内、`requestNotificationPermission()` の直後・`cinematicUnwatchedMark` チェックの前）
   - 通常のコールドスタートは必ずスプラッシュ→ウェルカムを経由する（main.js:228 `showSplashScreen()`）ため、これ1箇所で通常起動をカバーする
   - cinematicUnwatched（初回シネマ途中離脱）より talkReplayPending を**優先**する。両者が同時に成立することは実質あり得ないが、万が一の場合はモノローグ優先で固定
2. **`?from=notification` 分岐**（main.js:203 `if (urlParams.get('from') === 'notification')` ブロックの**先頭**）
   - この経路はスプラッシュを経由せず早期リターンするため独自フック必須
   - **注意**：ブロック先頭には既存の `history.replaceState` が無い（214行目にある）。モノローグへ return する前に `history.replaceState(null, null, window.location.pathname)` を実行し、URLパラメータを消費すること（残すと次回起動時に再度この分岐に入る）
3. **Service Worker メッセージ `notification-clicked`**（main.js:181-186 のリスナー内、`handleOSNotificationClick` 呼び出しの前）
   - `if (maybeShowTalkReplayMonologue()) return;` で通知表示をスキップ
4. **バックグラウンド復帰**（main.js:849 `visibilitychange` の `visible` ブランチの**先頭**）
   - `hasTalkEventResume` 判定（850行目）や `checkAndRestoreCafeIfNeeded()`（861行目）より**前**に置く。旧24時間自動復帰（`closedOnTalkBeforeEvent`→`screen-line` 直行）よりモノローグを優先するのが新機構の意図
   - 既に `screen-talk-replay` が表示中の場合は再遷移せず true を返すだけにする（多重発火防止）

### フック不要な経路（確認済み・入れてはいけない）

- **URLハッシュ `#notificationType=...`**（main.js:189-199）：コールドスタート時はこの後必ず `showSplashScreen()`→ウェルカムを通るため、ここでモノローグを出しても直後に上書きされる。ウェルカムクリック側（1）でカバーされるので**ここには入れない**
- **`DOMContentLoaded` 直下**：`checkAndRestoreCafeIfNeeded()`（main.js:172）の早期リターン経路はイベント画面途中離脱の復帰であり本仕様のスコープ外。talkReplayPending との同時成立時の優先順位はチャットEで扱う。チャットBでは触らない

## 5. モノローグ画面

- **新規 screen 要素を index.html に追加**（既存 `screen-monologue` は流用しない）。`screen-monologue`（index.html:382-387）の直後に配置：

```html
<div id="screen-talk-replay" class="screen screen-full">
    <img src="assets/images/monologue/monologue_hand.webp" alt="" class="bg-full">
    <div class="dialogue-container">
        <p class="dialogue-text">そういえばモブ君との会話、途中になってたな…</p>
    </div>
</div>
```

- 画像は `assets/images/monologue/` 内の既存素材 `monologue_hand.webp` のみ存在（確認済み）。テキストは仮文言でよい
- **CSS追加は不要**：`screen screen-full` / `bg-full` / `dialogue-container` / `dialogue-text` は全て既存クラス（style-screens.css:420-481）
- **表示方法**：`maybeShowTalkReplayMonologue()` 内で `playFadeTransition(() => showScreen('screen-talk-replay'))`（logic-router.js:1645 の既存フェードを使用。既存モノローグ main.js:533 と同じ演出）
- **タップ処理**：main.js の `DOMContentLoaded` 内で他画面と同様に1回だけリスナー登録（`{ once: true }` は付けない。画面要素は破棄されないため永続リスナーでよい）：

```js
const talkReplayScreen = document.getElementById('screen-talk-replay');
if (talkReplayScreen) {
    talkReplayScreen.addEventListener('click', function() {
        playFadeTransition(() => {
            showScreen('screen-line'); // ★チャットC/Dで再放送開始関数に差し替える
        });
    });
}
```

- **チャットB時点の暫定動作**：タップ→`showScreen('screen-line')` のみ（chatArea は空のまま。再放送はチャットC/Dの範疇）。既存 `showScreen('screen-line')` の巨大if-else分岐は `tappedNotification` 等が無ければ会話を構築しないため、そのまま呼んでよい
- **戻るボタン（line-header の矢印）との関係**：モノローグ画面には戻るUIが無く、タップ以外の遷移手段を作らないこと

## 6. 再放送の内容

`showScreen('screen-line')` の既存巨大if-else分岐（tappedNotificationData 等）は**通さない**。専用関数で chatArea を構築する。

### 共通の末尾（全バリアント共通）

1. `milestoneMessages[m]` の3連メッセージ（logic-router.js:1810-1831、マイルストーン別固定文）を順に表示
2. `stamp_now.webp` を replyArea に表示し、ユーザーのタップを待つ
3. タップ後：`m === 40` → `startEndingSequence()`、それ以外 → `isCafeImagesReady(m)` なら `showScreen('screen-cafe') + handleCafeEventWithJIT(m)`、未完了なら `showScreen('screen-walking') + startWalkingToDoor(m)`

### バリアント（talkReplayContext.variant で分岐）

会話の「前半」（報告〜リアクション部分）は、そのトーク画面で実際に表示されていた文脈を再現する。以下の4種：

- **'normal'（バナー無しの通常報告）**
  user: `userReplyDialogues.taskReports[currentReportTask]` → mobu: `savedTaskReactionText`（○○をニックネーム置換）→ 共通末尾へ

- **'onee'（oneeバナー絡みの報告）**
  mobu: oneeバナー文（`oneeResumeBanner`/`pendingOneeMessage`）→ user: 謝罪＋報告の定型文（logic-router.js:861行目の形式）→ mobu: `oneeResumeRecovery`（○○置換）→ mobu: `savedTaskReactionText` → 共通末尾へ
  ※節目は `oneeResumeMilestone` が保持

- **'followup'（recoveryFollowUp絡みの報告）**
  mobu: recoveryFollowUp のモブ文 → スタンプ選択UI（`showGenericStampReplySelector`）→ user: `followUpUserReactions[level]`（タスク報告を内包。level は `followUpAbandonDays` と `getMobuVersion()` から再計算）→ mobu: `savedTaskReactionText` → 共通末尾へ
  ※**重要**：`recoveryFollowUpFixedDialogue` は現在 `markRecoveryFollowUpDone()` 内で削除される（logic-router.js:1250行目付近）。再放送用に別キー（例: `replayFollowUpDialogue`）へ退避保存する変更が必要。表示された文面をそのまま保存すればよい

- **'slot'（スロットバナー絡みの報告）**
  mobu: バナー文（periodic は `fixedSlotDialogue_{date}_{slot}` の text、sabori は `saboriPendingDialogue` の text）→ スタンプ選択 → user: `pendingBannerFollowUpUserLines` からランダム選択＋タスク報告定型文 → mobu: `savedTaskReactionText` → 共通末尾へ

### variant の判定方法

`talkReplayContext` 記録時に確定させる。判定優先順位：`oneeResumeMilestone` あり→'onee'、`recoveryFollowUpTalkShown==='true'` またはRecoveryPhase2待ち→'followup'、**このトーク画面の開始がスロットバナーに由来する証拠がある**→'slot'、いずれもなし→'normal'。

**'slot' 判定の厳格ルール（最重要）**：
- 根拠にしてよいのは「このトーク画面が実際にどのバナーから始まったか」を示すキーのみ（例：`tappedNotificationData` の type、`currentBannerType`、`currentBannerSlotInfo`、`saboriPendingDialogue` 等）
- **`getPendingBanners()` の件数・未処理バックログの存在を判定根拠にしてはならない**。バナーを経由していない通常報告でもバックログが残っているのが普通の状態であり、これを根拠にすると通常トークが 'slot' と誤判定され、再放送冒頭に無関係なバナー文が出る
- 判定に使う各キーについて、実装前にコード内の `setItem`/`removeItem` を全て検索し、「いつセットされ・いつ消えるか」のライフサイクルを確認してから採用すること。セット箇所が「バナー表示時」なのか「バナータップでトーク開始時」なのかで意味が変わるため、確認結果を実装報告に含めること

記録タイミングは2箇所：
- `checkAndSetupEvent()` で `eventTriggeredMilestone > 0` となり招待メッセージを表示する分岐（logic-router.js:1807-1882）… 通常・onee・followup・slot 全経路がここを通る
- トーク画面で閉じた時点でまだ招待が始まっていない場合（報告〜リアクション途中の離脱）は、hide 時に同じ判定関数で context を構築する

**context の再保存ポリシー**：
- 同一マイルストーンについて context が既に存在する場合、hide 時に**再構築しない**（招待時点＝checkAndSetupEvent で退避した文脈を優先して維持する）
- 理由：招待後に `pendingOneeMessage` 等の文脈キーが消費・削除される経路があり、hide 時点で再構築するとかえって文面が欠落するため
- 例外：context が存在しない、または context.milestone が今回の対象マイルストーンと異なる場合のみ新規構築する

## 7. 既存機能との関係（干渉防止・最重要）

新機構と旧機構が同時に動くと二重表示・矛盾が起きる。以下を必ず確認・整理すること：

- **旧トーク離脱機構を新機構で置き換える**：`talkAbandonRescuePending` / `closedOnTalkBeforeEvent` / `talkAbandonRescueInTalk` / `talkAbandonRescueBackLeft` / `talkAbandonRescueMonologueExit` / `talkAbandonRescueReportMilestone` / `talkAbandonRescueBannerClosed_*` / `showTalkAbandonRescueBannerIfNeeded()`。これらは「トーク画面離脱→イベント誘導」の旧来経路。新機構稼働後に残すと競合するため、talkReplayPending が有効な間は旧rescueバナーを出さない・旧フラグを新規セットしない等の整理が必要。**既存キーの削除ではなく「新機構優先」のガードで済ませるのが安全**
- **イベント途中離脱機構は触らない**：`cafeExitTime_*` / `checkAndRestoreCafeIfNeeded()` / `shouldShowReturnBanner()` / `showReturnBannerIfNeeded()` / `markReturnBannerAsShown`
- **戻るボタン強制回収（screen-monologue）は触らない**
- `savedTaskReactionText` / `replayReactionText` / `currentReportTask` / `oneeResume*` / `pendingOneeMessage` 等の既存保存キーは、再放送で参照するだけ。上書き・削除タイミングを変えないこと（ただし §6 followup の `replayFollowUpDialogue` 新設は例外）

## 8. 注意点・エッジケース

- **報告〜リアクション途中で閉じた場合**：`isInvited` は `checkAndSetupEvent` 内で初めて立つため、hide 時判定は「invited済み」だけでなく「prevTotal<m<=currTotal の未解決またぎ」も拾う必要がある（§3参照）
- **モノローグが全ルートをゲートする設計**：talkReplayPending 中はユーザーはホームのタスク報告に辿り着けない（毎回モノローグ→再放送→イベントが先）。したがって再放送で使う `currentReportTask`/`savedTaskReactionText` が再放送前に別報告で上書きされることはない想定だが、念のためセット時点の値を context に退避する設計が安全
- **40の場合**：`isWatched_40` は使われず `isEndingViewed` で判定。stamp後は `startEndingSequence()`
- **OS通知からの起動を含む全経路でモノローグが出ること**をテストで確認すること（§4の5経路）
- 既存の `talkAbandonRescueBackLeft`（戻るボタン→モノローグ経由）で `talkAbandonRescueMonologueExit` が記録される経路（main.js:826）との整合も確認すること

---

# チャット別実装詳細

## 9. チャットCスコープ：'normal'バリアント再放送

### 9-1. talkReplayContext のフィールド（チャットA実装済み・変更禁止）

`talkReplayContext` は JSON で以下のフィールドを持つ：`{ milestone, variant, reportTask, reportText, reactionText, bannerText, recoveryText }`。`reportText`/`reactionText`/`bannerText`/`recoveryText` はニックネーム置換済みの完成形。再放送側はこれを**読むだけ**で、文面の再生成・抽選は行わない。

### 9-2. showScreen('screen-line') の既存フローを遮断するガード（必須）

`showScreen('screen-line')` は呼ばれるたびに会話フロー全体（タスク報告・バナー・フォローアップ等の巨大if-else、logic-router.js:754-1324）を自動起動する。**再放送でこれを通すと会話が二重に流れる**。以下のガードを実装すること：

- モノローグのタップ処理（§5）を以下に変更：

```js
talkReplayScreen.addEventListener('click', function() {
    playFadeTransition(() => {
        localStorage.setItem('talkReplayActive', 'true');
        showScreen('screen-line');
        startTalkReplay();
    });
});
```

- `showScreen` 内 `screenId === 'screen-line'` 分岐の先頭（既存の要素取得・`chatArea.innerHTML=''`・`isBackButtonBlocked=false` 設定の直後、tappedNotificationData のif-elseの**前**）に以下を挿入：

```js
if (localStorage.getItem('talkReplayActive') === 'true') {
    inputBar.style.display = 'none';
    moodSelector.style.display = 'none';
    document.getElementById('generic-stamp-selector').style.display = 'none';
    replyArea.style.display = 'none';
    window.isBackButtonBlocked = true;
    return;
}
```

- `return` は安全（showScreen関数は1355行目で終了し、この分岐が最後の一致分岐のため後続処理をスキップしない）
- `window.isBackButtonBlocked = true` の理由：再放送は必ずイベントへ続くため、再放送中の戻るボタンを封じる（スタンプ待ちの既存挙動 willCafeEventTriggerNow()=true と同等）。これにより「再放送途中に戻る→talkReplayActiveが残ったまま別のトーク画面に入る」事故を防ぐ

### 9-3. startTalkReplay() の構造

logic-router.js に新規関数 `startTalkReplay()` を実装：

1. `talkReplayContext` を読み、JSONパース失敗・milestone不正の場合は `talkReplayActive`/`talkReplayPending`/`talkReplayContext` を全てremoveItemし `showScreen('screen-home')` で終了（安全側フォールバック）
2. `variant` で分岐して会話を構築（チャットCは 'normal' のみ。他variantはチャットDで追加。未知のvariantは 'normal' と同じ扱いでよいが、報告・反応が空なら節目メッセージのみ流す）
3. 共通末尾（全variant共通、§6参照）：マイルストーン3連 → stamp_now → イベント遷移

### 9-4. 'normal'バリアントの会話列（ライブの通常報告フロー 1295-1323行目に対応）

ライブでは「報告→リアクション→(30%気分共有or汎用スタンプ)→checkAndSetupEvent」を通るが、再放送では**気分共有・汎用スタンプ返信を省略**し、以下のみ再現（§1の合意済み）：

1. `appendLineMessage('user', context.reportText, 500)` ※reportTextが空ならスキップ
2. `appendLineMessage('mobu', context.reactionText, 1500)` ※reactionTextが空ならスキップ
3. → 共通末尾へ

### 9-5. 共通末尾の実装詳細

- **milestoneMessages の共有化（必須リファクタ）**：現在 `checkAndSetupEvent` 内のローカルconst（logic-router.js:1956-1977）。文面の二重管理を防ぐため、**関数外のモジュールスコープconstに移動**し、`checkAndSetupEvent` と `startTalkReplay` の両方から参照する。文面自体は一切変更しない
- 表示タイミング（ライブの checkAndSetupEvent 1987-2029行目に合わせる）：
  - `messages[0]` を delay、`messages[1]` を delay+1500、`messages[2]` を delay+3000 で `appendLineMessage('mobu', ...)`
  - delay+4500 後に stamp_now 表示：`inputBar`/`moodSelector`/`generic-stamp-selector` を `display:none`、`replyArea`（notification-reply-area）を `display:flex`、`replyStamp.src = 'assets/images/stamp_now.webp'`、cloneNodeして `{ once: true }` のclickリスナーを付ける（1985-2027行目と同じ手順）
- **stamp_now タップ時の処理**（ライブ 2005-2027行目に対応＋再放送固有の解除）：
  1. `appendUserStampMessage('assets/images/stamp_now.webp')`
  2. `localStorage.setItem('talkReadConfirmedTime', Date.now().toString())`
  3. `localStorage.removeItem('talkResumeData')` / `talkStampPending` / `talkResumeMark`
  4. `setIsInvited(m, true)`（※節目またぎ済みだが招待未了のケースでは未セットのため必須。既にセット済みなら上書き無害）
  5. `savedEventMilestone` が未セットなら `setItem(String(m))`（checkAndSetupEvent 1946行目と同じ記録。既にあれば触らない）
  6. **`talkReplayPending` / `talkReplayContext` / `talkReplayActive` をremoveItem**（§3の解除条件「イベント遷移直前」）
  7. `setTimeout(500)` 後、ライブと同一の分岐：`m === 40` → `playFadeTransition(() => startEndingSequence())`、`isCafeImagesReady(m)` → `playFadeTransition(() => { showScreen('screen-cafe'); handleCafeEventWithJIT(m); })`、それ以外 → `playFadeTransition(() => { showScreen('screen-walking'); startWalkingToDoor(m); })`

### 9-6. チャットCでやらないこと

- onee / followup / slot バリアントの会話構築（チャットD）
- `replayFollowUpDialogue` の退避保存（チャットD。チャットAで先行実装済みの部分はそのまま）
- 旧rescue機構・カフェ復元・戻るボタンモノローグとの干渉整理（チャットE）
- `talkReplayActive` の他の解除経路の追加（スタンプタップ時の解除のみ。戻るボタンは 9-2 の isBackButtonBlocked=true で封じるため不要）

## 10. チャットDスコープ：'onee' / 'followup' / 'slot' バリアント

`startTalkReplay()`（§9-3）の variant 分岐に3ケースを追加する。共通末尾（§9-5）は全variantで同一。会話の「前半」のみvariant別、スタンプ待ち・イベント遷移・解除処理は共通。

### 10-1. 'onee'（オネェ関連トークで節目をまたいだ場合）

ライブの対応箇所：logic-router.js:851-888（tappedNotification type 'onee' + oneeResumeMilestone 経由）。

会話列（context の完成形テキストをそのまま使う）：

1. `appendLineMessage('mobu', context.bannerText, delay)` — オネェのバナー/通知文（`@@` を含む場合は `appendSplitDialogueMessage` に切替）
2. `appendLineMessage('user', `心配させてごめんね💦でも、今日はタスクこなしたから✌️${context.reportText}`, delay)` — ライブ861行目と同一定型文
3. `context.recoveryText` があれば `appendRecoveryDialogueMessage('mobu', context.recoveryText, delay)`（`@@` 分割対応の既存関数を使う。864行目と同じ）
4. `context.reactionText` があれば `appendLineMessage('mobu', context.reactionText, delay)`
5. → 共通末尾へ

**スタンプタップ時の追加解除（onee専用）**：§9-5の共通解除に加えて、以下をremoveItem：`oneeResumeMilestone` / `oneeResumeBanner` / `oneeResumeRecovery` / `oneeResumeLevel` / `pendingOneeMessage` / `talkResumeOnee`。これらはライブではトーク消費時に消えるが、アプリを閉じたタイミングによっては残留し、次回報告時にオネェ復帰フローを誤発火させるため。

### 10-2. 'followup'（recoveryFollowUp 関連トークで節目をまたいだ場合）

ライブの対応箇所：logic-router.js:1201-1292。

会話列：

1. `appendLineMessage('mobu', context.bannerText, delay)` — followUp のモブ文（`replayFollowUpDialogue` から退避済みの完成形）
2. `showGenericStampReplySelector(callback)` で**ユーザーにスタンプを選ばせる**（ライブ1258行目と同じ。自動再生しない）
3. callback内：`appendUserStampMessage(stampSrc)` → `appendLineMessage('user', followUpReportLine, delay)`
   - `followUpReportLine` はライブ1233-1237行目の `followUpUserReactions` と同じ3テンプレを context から再構築：
     - lv1: `あ、そういえば、${context.reportText}`
     - lv2: `それはそうと、${context.reportText}`
     - lv3: `あ、ちなみにね、${context.reportText}`
   - レベル判定はライブ1202-1205行目と同一：`followUpAbandonDays >= 10 → 'lv3'`、`>= 4 → 'lv2'`、それ以外 `'lv1'`
4. `context.reactionText` があれば `appendLineMessage('mobu', context.reactionText, delay)`
5. → 共通末尾へ

**スタンプタップ時の追加処理（followup専用）**：ライブの `markRecoveryFollowUpDone()`（1247-1254行目）相当を実行：`recoveryFollowUpShownAt` が未セットなら現在時刻をsetItem、`setIsWaitingForRecoveryPhase2(false)`、`recoveryFollowUpFixedDialogue` と `recoveryFollowUpTalkShown` をremoveItem。これを行わないと「フォローアップ未消化」状態が残り、イベント後の次回報告でフォローアップが再発火する。

### 10-3. 'slot'（スロットバナー関連トークで節目をまたいだ場合）

ライブの対応箇所：logic-router.js:1055-1097（pendingBanners経路）と 3202-3291（handleBannerAwareTaskReport）。両経路で共通する会話構造を再現する。

会話列：

1. `appendLineMessage('mobu', context.bannerText, delay)` — バナー文（`@@` を含む場合は `appendSplitDialogueMessage`）
2. `showGenericStampReplySelector(callback)` でユーザーにスタンプを選ばせる
3. callback内：`appendUserStampMessage(stampSrc)` → `appendLineMessage('user', pendingBannerFollowUpUserLines[random], delay)`（logic-router.js:265の既存配列からランダム。ライブ1074行目と同じ）→ `appendLineMessage('user', context.reportText, delay)`
4. `context.reactionText` があれば `appendLineMessage('mobu', context.reactionText, delay)`
5. → 共通末尾へ

**スタンプタップ時の追加解除（slot専用）**：§9-5の共通解除に加えて `replayBannerText` / `replayRecoveryText` / `replayReactionText` / `replayGlowMark` をremoveItem（ライブ1049-1050, 988-989行目と同じ消費動作）。`currentBannerType` / `currentBannerSlotInfo` / `saboriPendingDialogue` / `pendingBanners` には**触れない**（バナーシステムの管理領域であり、再放送時点では別のバナー状態に変わっている可能性があるため）。

### 10-4. 全variant共通の追加解除（§9-5の6項目に追加）

スタンプタップ時の共通解除リストに以下を追加：`replayBannerText` / `replayRecoveryText` / `replayReactionText` / `replayGlowMark`。これらはライブのスタンプ処理で消費・削除される一時キーであり、再放送完了時に残すと次回トークで誤参照される。

### 10-5. variant判定根拠キーの扱い

再放送中・スタンプタップ時に `oneeResumeMilestone` / `recoveryFollowUpTalkShown` / `currentBannerType` 等を**新たにsetItemしない**。variantは context に確定済みの値を使い、ライブ側の判定ロジック（`determineTalkReplayVariant`）を再実行しない。

## 11. チャットEスコープ：干渉整理と最終確認

### 11-1. 必須のコード変更（4件）

**E-1. トーク画面離脱時の旧rescue記録を新機構で置き換える（main.js:835-848）**

現状、`screen-line` で hidden になった時、旧機構が `closedOnTalkBeforeEvent` と `talkAbandonRescuePending` をセットしてから `handleTalkReplayHiddenOnTalkScreen()` が走る（main.js:839-847）。このままだと旧機構の記録が残り、以下の誤動作が起きる：

- `talkAbandonRescuePending` → `showTalkAbandonRescueBannerIfNeeded()` が旧rescueバナーを出す
- `closedOnTalkBeforeEvent` → 24時間以内の自動復帰（main.js:219,251,850）が `screen-line` 直行でモノローグを迂回する
- タスク完了時 main.js:424-431 が `talkAbandonRescueReportMilestone` をセット → 旧rescue報告フロー（logic-router.js:889-940）が起動

**修正**：`handleTalkReplayHiddenOnTalkScreen()` を旧セット処理の**前**に移動し、`talkReplayPending` がセットされた場合は旧キー（`closedOnTalkBeforeEvent` / `talkAbandonRescuePending`）を**セットしない**。実装方法は「先に handleTalkReplayHiddenOnTalkScreen() を呼び、その後 `if (!localStorage.getItem('talkReplayPending'))` で旧セットを囲む」等、実装者が安全な形でよい。`talkResumeMark` の removeItem 等の他の処理はそのまま残す。

**E-2. モノローグ表示時に旧rescueキーを解除（maybeShowTalkReplayMonologue 内）**

`talkReplayPending` が有効と判定されモノローグを出す直前に、以下をremoveItem：`closedOnTalkBeforeEvent` / `talkAbandonRescuePending` / `talkAbandonRescueReportMilestone` / `talkAbandonRescueInTalk` / `talkAbandonRescueBackLeft`。

理由：E-1適用前に記録されたキーや、他経路（logic-router.js:873,3287等の一時セット）で残ったキーを、新機構がイベントを管理している間は無効化する。`talkAbandonRescueBackLeft` を消すと `hasTalkEventResume`（main.js:850）が有効化され得るが、`closedOnTalkBeforeEvent` も同時に消すため実害なし。`talkAbandonRescueBannerClosed_{m}` / `talkAbandonRescueMonologueExit` は残してよい（旧バナー専用の記録で、新機構とは無関係）。

**E-3. checkAbandonment に talkReplayPending ガード追加（logic-state.js:147-148 付近）**

現状サボり判定は `talkAbandonRescuePending` を見ているが、E-1以降はトーク離脱時にそれがセットされなくなる。`talkReplayPending` が有効な間はサボり判定をスキップする条件を追加（`talkAbandonRescuePending` と同じ扱い）。これがないと、トーク離脱中に日付を跨いだ場合にサボり回復フローが誤発火する。

**E-4. showTalkAbandonRescueBannerIfNeeded に保険ガード追加（logic-router.js:3899）**

関数冒頭に `talkReplayPending` が有効なら `return false` を追加。E-1/E-2で到達不能のはずだが、経路の見落としに対する保険として安価なので入れる。

### 11-2. コード確認済み・変更不要の領域

| 領域 | 判定 | 理由 |
|---|---|---|
| `checkAndRestoreCafeIfNeeded`（DOMContentLoaded main.js:172 / visible main.js:861） | 変更不要 | カフェ途中離脱の復帰は別仕様。talkReplayPending との同時成立は「カフェ離脱→30分以内に別トークで閉じた」稀ケースのみで、その場合カフェ復帰が優先されても結果的にイベントへ辿り着き、視聴完了で pending は遅延解除される。**既知の許容エッジとして記録** |
| `resetAllData`（logic-state.js:235） | 変更不要 | `localStorage.clear()` で新キー3種も自動消去される |
| `hasPendingUnwatchedEvent` / `suppressOneeResumeBanner` / epilogue popup | 変更不要 | pending中はモノローグが全経路をゲートするためホームに到達不能。スタンプ後は invited&&watched で既存条件が正しく効く |
| `checkAndSetupEvent` のイベントキューガード（1930行目） | 変更不要 | 未視聴イベントがある間は新規検知を保留する既存仕様と整合。再放送はこの関数を通らない |
| `savedEventMilestone` | 変更不要 | 消されない既存仕様。`closedOnTalkBeforeEvent` が消えれば参照経路（1943行目）が死ぬため無害 |
| `talkResumeMark` / `talkResumeData` / `talkStampPending` | 変更不要 | talkResumeMark は setItem 箇所が存在しない dead key。残りはスタンプ時解除済み |
| 旧 `screen-monologue`（戻るボタン強制回収 main.js:520-548） | 変更不要 | 発火には screen-line 上での戻るボタンが必要。再放送中は isBackButtonBlocked=true で封じ済み。再放送完了後は pending 解消済み |
| `talkAbandonRescueBannerClosed_{m}` | 変更不要 | 旧バナー専用。E-4のガードで新機構中は参照されない |
| `handleCafeEvent`（dead code） | 変更不要 | 呼び出し元なし |

### 11-3. 最終確認チェックリスト（実装後に全て確認すること）

- [ ] トーク画面で閉じる → 全5経路（コールドスタート・?from=notification・SW通知タップ・バックグラウンド復帰）でモノローグが出る
- [ ] モノローグ→タップ→各variantの再放送→stamp_now→イベント、の一連が完走する
- [ ] 再放送完了後のアプリ再起動でモノローグが出ない（pending解消確認）
- [ ] 再放送途中でアプリを閉じる → 次回もモノローグから最初の再放送
- [ ] イベント視聴完了後にトーク画面へ24時間自動復帰しない（旧rescueキー解除の確認）
- [ ] ホーム画面に旧rescueバナー（talk_abandon_rescue型）が出ない
- [ ] トーク離脱中に日付を跨いでもサボり回復フローが誤発火しない
- [ ] staff roll（全データリセット）後に talkReplayPending が残らない
- [ ] イベント途中離脱の既存挙動（30分カフェ復帰・リターンバナー）が変わっていない
- [ ] 戻るボタン強制回収（screen-monologue）の既存挙動が変わっていない
