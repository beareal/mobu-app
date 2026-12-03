# HANDOFF

## 実装仕様書：recoveryFollowUp の会話フロー変更（スタンプ挿入）

このチャットでは「私の指示通りに実装する」だけ。設計の追加・変更・改善提案は不要。既存コードを破壊しないこと。

### 対象箇所

`logic-router.js` の `showScreen('screen-line')` 内、タスク報告フローの recoveryFollowUp 分岐。

- 発火条件：`logic-router.js` 1201行目
  `if (!justRecovered && getIsWaitingForRecoveryPhase2() && !localStorage.getItem('oneeResumeMilestone') && localStorage.getItem('recoveryFollowUpTalkShown') !== 'true')`
- 現在の会話シーケンス：1201〜1245行目
- 後続処理（タスクリアクション〜スタンプ選択〜checkAndSetupEvent）：1246〜1276行目

### 現行フロー

1. `followUpAbandonDays` から `followUpLevel`（lv1/lv2/lv3）を決定（1202-1205行目）
2. `recoveryFollowUpDialogues[version][level]` から未表示のセリフをランダム選択し `recoveryFollowUpFixedDialogue` に保存、ニックネーム置換して `appendLineMessage('mobu', ...)` で表示（1207-1230行目）
3. `followUpUserReactions[followUpLevel]` を `appendLineMessage('user', ...)` で即時表示。テキスト内に `userTaskReportText`（タスク報告）を内包（1232-1238行目）
4. フラグ更新：`recoveryFollowUpTalkShown='true'`、`recoveryFollowUpShownAt`、`setIsWaitingForRecoveryPhase2(false)`、`recoveryFollowUpFixedDialogue` 削除、`oneeMessageUsed = true`、ホームのバナー非表示（1239-1244行目）
5. else 分岐でタスクへのリアクション表示（`pickTaskReactionDialogue` → `replayReactionText` 保存）→ 30%で気分共有 or `showGenericStampReplySelector` → `checkAndSetupEvent()`（1246-1276行目）

### 変更後フロー

1. 現行と同じく `recoveryFollowUpDialogues` のモブセリフを表示
2. **その直後、`followUpUserReactions` のテキスト表示をやめ、代わりに5種スタンプ選択UIを表示する**
   - 既存関数 `showGenericStampReplySelector(onStampSelected)`（`logic-router.js` 3337行目）をそのまま使う。内部で inputBar 非表示・replyArea 非表示・generic-stamp-selector 表示・スタンプの click で `onStampSelected(clonedStamp.src)` を呼ぶ
   - スタンプがタップされたら `appendUserStampMessage(stampSrc)`（`logic-router.js` 3303行目）でユーザー発言欄にスタンプ画像を表示する。**スタンプ表示が完了してから次へ進む**
3. スタンプ表示の後、`followUpUserReactions[followUpLevel]` を `appendLineMessage('user', ...)` で表示（テキスト内容・lv分岐は現行のまま）
4. フラグ更新（`recoveryFollowUpTalkShown` 等）は現行と同じ内容を、③のユーザー発言表示後に行う
5. その後の流れ（タスクリアクション → 気分共有 or スタンプ選択 → `checkAndSetupEvent`）は現行と同じ

### 実装上の注意（この修正の核心）

- 現在は②〜④まで `initialDelay` を同期的に積み増して連続表示している。スタンプ選択は**ユーザーのタップ待ち**になるため、③のテキスト表示・フラグ更新・`oneeMessageUsed = true`・後続のタスクリアクション・次のスタンプセレクタ・`checkAndSetupEvent` は**全てスタンプ選択のコールバック内に移す**必要がある
- `initialDelay`・`reportedTask`・`userTaskReportText`・`shouldGlowBackButton`・`pendingOneeMessage` 等、後続で使う変数のスコープがコールバック化で切れないよう注意する
- `oneeMessageUsed` はスタンプコールバック内で `true` にし、後続の else 相当処理（タスクリアクション〜`checkAndSetupEvent`）もコールバック内で実行する形に再構成する
- `showGenericStampReplySelector` は内部で `window.oneeResumeStart` の処理も持つ（3353-3357行目）。今回は `oneeResumeMilestone` が無い分岐内なので影響しないが、既存の他の呼び出し箇所の挙動を変えないこと
- スタンプのタップは `{ once: true }` で1回限り。連打・二重発火を防ぐ既存の作法（cloneNodeしてリスナー付け替え）をそのまま使う

### 変更してはいけないもの

- `followUpUserReactions` のテキスト内容（lv1/2/3）
- `recoveryFollowUpDialogues` のセリフ内容と選択ロジック（ランダム・ログ管理・`recoveryFollowUpFixedDialogue` 保存）
- 発火条件（1201行目の if 文）
- 後続のタスクリアクション〜`checkAndSetupEvent` の内容自体（実行タイミングがコールバック化するだけ）
- 他のスタンプセレクタ呼び出し箇所（タスク報告通常フロー、oneeResume等）の挙動

### 補足（このチャットの別件・実装しない）

- 別チャットで「イベント未視聴時のトーク再放送＋モノローグ画面」機能を実装予定。その際、会話の各要素は「保存済みデータ or 固定文」から再現する設計。今回の修正で会話構造が「モブセリフ→スタンプ→ユーザー発言（タスク報告含む）」に変わる点だけ認識しておくこと
