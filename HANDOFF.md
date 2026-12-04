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
