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

## 4. 表示トリガー（全ルート網羅・最重要）

「アプリを開くたび」なので、以下**全ての起動・復帰経路**で、他の画面決定より先に `talkReplayPending` をチェックする共通関数（例: `maybeShowTalkReplayMonologue()`、戻り値 boolean）を呼ぶ：

1. コールドスタート → ウェルカム画面クリック（main.js:235-266 の main_loop 分岐）
2. コールドスタート → `?from=notification` 分岐（main.js:203-227）
3. コールドスタート → URLハッシュ通知 `#notificationType=...`（main.js:189-199）
4. アプリ起動中のOS通知タップ → Service Worker メッセージ `notification-clicked`（main.js:181-186 → handleOSNotificationClick）
5. バックグラウンド復帰 → `visibilitychange` visible（main.js:848-872）

- 上記いずれかで talkReplayPending が有効なら、**OS通知・バナー・その他の画面遷移より優先**してモノローグ画面を出す
- `DOMContentLoaded` の `checkAndRestoreCafeIfNeeded()`（main.js:172）よりも後 or 前かは、イベント途中離脱との競合がないか実装時に確認すること（talkReplayPending はトーク離脱専用なので原則競合しないはずだが、フラグの同時存在ケースを洗うこと）

## 5. モノローグ画面

- **新規 screen 要素を追加**（例: `screen-talk-replay`）。既存 `screen-monologue` は流用しない
- 内容：一人称視点の画像＋テキスト「そういえばモブ君との会話、途中になってたな…」（文言は仮。画像は `assets/images/monologue/` 配下の既存素材から選定）
- タップで `showScreen('screen-line')` → 再放送開始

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

`talkReplayContext` 記録時に確定させる。判定優先順位の目安：`oneeResumeMilestone` あり→'onee'、`recoveryFollowUpTalkShown==='true'` またはRecoveryPhase2待ち→'followup'、`currentBannerType` が periodic/sabori または pendingBanners あり→'slot'、いずれもなし→'normal'。

記録タイミングは2箇所：
- `checkAndSetupEvent()` で `eventTriggeredMilestone > 0` となり招待メッセージを表示する分岐（logic-router.js:1807-1882）… 通常・onee・followup・slot 全経路がここを通る
- トーク画面で閉じた時点でまだ招待が始まっていない場合（報告〜リアクション途中の離脱）は、hide 時に同じ判定関数で context を構築する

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
