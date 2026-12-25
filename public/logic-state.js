// ===============================================
// State Management (データの保存・読み込み)
// ===============================================

/**

一意のユーザーIDを生成し、LocalStorageに保存する

@returns {string} 生成された、または既存のユーザーID
*/
function generateUserId() {
let userId = localStorage.getItem('userId');
if (!userId) {
userId = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
localStorage.setItem('userId', userId);
}
return userId;
}

// ===============================================
// 購入キー認証：サーバーAPIとの通信
// ===============================================

async function postKeyApi(path, payload) {
    const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('key api ' + res.status);
    return res.json();
}

/**
 * 購入キーをサーバーで照合・有効化する
 * @returns {Promise<{status:'ok',token:string}|{status:'invalid_key'}|{status:'rate_limited'}|{status:'network_error'}>}
 */
async function activatePurchaseKeyApi(key) {
    try {
        const data = await postKeyApi('/api/activate-key', { key });
        if (data && data.ok === true && data.token) return { status: 'ok', token: data.token };
        if (data && data.reason === 'rate_limited') return { status: 'rate_limited' };
        return { status: 'invalid_key' };
    } catch (e) {
        console.error('購入キーの照合に失敗:', e);
        return { status: 'network_error' };
    }
}

/**
 * 保存済み端末トークンがまだ有効かサーバーに確認する
 * @returns {Promise<'valid'|'invalid'|'unknown'>} unknown=通信失敗など判定不能
 */
async function checkDeviceTokenApi(token) {
    try {
        const data = await postKeyApi('/api/check-device', { token });
        if (data && data.ok === true) return data.valid === true ? 'valid' : 'invalid';
        return 'unknown';
    } catch (e) {
        console.error('端末の有効性確認に失敗:', e);
        return 'unknown';
    }
}

/**
 * 端末がまだ有効かサーバーに確認する。
 * 「トークン不一致」と明確に返った時だけ購入キー確認済みを取り消してキー入力画面へ戻す。
 * 通信失敗・サーバーエラー・トークン未保存の場合は何もせず true を返す。
 * @returns {Promise<boolean>} false=無効と判定されキー画面へ戻した
 */
async function verifyDeviceValidity() {
    if (localStorage.getItem('purchaseKeyVerified') !== 'true') return true;
    const token = localStorage.getItem('deviceToken');
    if (!token) return true;
    const result = await checkDeviceTokenApi(token);
    if (result === 'invalid') {
        handleDeviceInvalidated();
        return false;
    }
    return true;
}

/**
 * 別端末でキーが入力されてこの端末が無効になった時の処理。
 * 進行データには触れず、キー再入力で復帰できる状態にする。
 */
function handleDeviceInvalidated() {
    localStorage.setItem('purchaseKeyVerified', 'false');
    localStorage.setItem('deviceInvalidated', 'true');
    const err = document.getElementById('key-error-message');
    if (err) err.textContent = '別の端末でキーが入力されたため、この端末は使えなくなりました';
    showKeyScreen();
}

/**

LocalStorageに保存されたタスクを読み込み、ホーム画面の表示を更新する
*/
function updateHomeTasks() {
    const storedTasks = localStorage.getItem('selectedTasks');
    if (storedTasks) {
        const tasks = JSON.parse(storedTasks);
        const homeLabels = document.querySelectorAll('.task-chip-home .chip-label');
        const homeInputs = document.querySelectorAll('.task-chip-home .chip-checkbox');

        tasks.forEach((taskName, index) => {
            if (homeLabels[index]) homeLabels[index].textContent = taskName;
            if (homeInputs[index]) {
                homeInputs[index].value = taskName;
                homeInputs[index].checked = false;
            }
        });
    }
}

// ===============================================
// 累計タスク達成回数の管理
// ===============================================

function getTotalTasksCompleted() {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('test_total')) {
        return parseInt(urlParams.get('test_total'), 10);
    }
    return parseInt(localStorage.getItem('totalTasksCompleted') || '0', 10);
}

function addTasksCompleted(countToAdd) {
const currentTotal = getTotalTasksCompleted();
const newTotal = currentTotal + countToAdd;
localStorage.setItem('totalTasksCompleted', newTotal.toString());
}

function setPreviousTotalTasks(totalTasks) {
localStorage.setItem('previousTotalTasks', totalTasks.toString());
}

function getPreviousTotalTasks() {
return parseInt(localStorage.getItem('previousTotalTasks') || '0', 10);
}

// ===============================================
// Phase 3-5: オネェ化・放置判定ロジック (ここから追加)
// ===============================================

// 最後にタスクを完了したゲーム日付を更新・取得する
function saveLastCompletionGameDate() {
    localStorage.setItem('lastCompletionGameDate', getGameDate());
}

function getLastCompletionGameDate() {
    return localStorage.getItem('lastCompletionGameDate');
}

// 復帰プロセス段階2（IINEバナー）の表示待ちフラグ管理
function setIsWaitingForRecoveryPhase2(value) {
    localStorage.setItem('isWaitingForRecoveryPhase2', value ? 'true' : 'false');
}

function getIsWaitingForRecoveryPhase2() {
    return localStorage.getItem('isWaitingForRecoveryPhase2') === 'true';
}

/**
 * サボり日数（abandonDays）を保存・取得する
 * 仕様書 3-3, 7 の要件に基づき追加
 */
function setAbandonDays(days) {
    localStorage.setItem('abandonDays', days.toString());
}

function getAbandonDays() {
    return parseInt(localStorage.getItem('abandonDays') || '0', 10);
}

// モブ君の現在の状態を保存する（例：'normal', 'onee_lv1'など）
function setMobuState(state) {
localStorage.setItem('mobuState', state);
}

// モブ君の現在の状態を取得する
function getMobuState() {
return localStorage.getItem('mobuState') || 'normal';
}

/**
 * サボり状態をリセットする（タスク完了時に呼び出し）
 * 仕様書 3-3, 7 準拠
 * 注意：Phase 2フラグのセットは、LINEメッセージ表示後に行うためここでは保留（仕様書 5-1）
 */

function resetAbandonment() {
    const currentState = getMobuState();

    // サボり状態（onee_lv1~3）から復帰する場合のみ、元のレベルを記憶
    
    if (currentState !== 'normal') {
        localStorage.setItem('lastRecoveryLevel', currentState);
    }
    // 今回の報告でたった今復帰したかどうかの使い捨て目印（ステップ0-2）
    if (currentState !== 'normal') {
        localStorage.setItem('justRecoveredThisReport', 'true');
    }
 if (currentState !== 'normal') {
        localStorage.setItem('followUpAbandonDays', getAbandonDays().toString());
    }
    localStorage.setItem('lastAbandonDaysBeforeReset', getAbandonDays().toString());
    setAbandonDays(0);
    setMobuState('normal');
    console.log("サボり状態をリセットしました（正常復帰）");
}

/**
 * 最後に完了した日付との差分を計算し、サボり判定を行う（朝4時リセット基準）
 * 要件：累計1回以上の完了者が対象。差分1日以上でサボり確定。
 */
function checkAbandonment() {
    const totalTasks = getTotalTasksCompleted();
    // 1. 累計1回も完了していないユーザーは判定対象外 (仕様書 2-2)
    if (totalTasks === 0) return;
    if (hasPendingUnwatchedEvent()) return;
    const talkAbandonPendingMilestone = parseInt(localStorage.getItem('talkAbandonRescuePending') || '0', 10);
    if (talkAbandonPendingMilestone && localStorage.getItem('talkAbandonRescueBannerClosed_' + talkAbandonPendingMilestone) !== 'true') return;
    const talkReplayPendingMilestone = parseInt(localStorage.getItem('talkReplayPending') || '0', 10);
    if ([10, 20, 30, 40].includes(talkReplayPendingMilestone)) return;
    if ([10, 20, 30].some(m => getIsInvited(m) && !getIsWatched(m) && getCafeExitTime(m))) return;
    if (localStorage.getItem('cinematicUnwatched')) return;
    const abandonmentPrevTotal = getPreviousTotalTasks();
    const abandonmentCurrentTotal = getTotalTasksCompleted();
    const hasUndetectedMilestoneCrossing = [10, 20, 30, 40].some(m =>
        abandonmentPrevTotal < m && abandonmentCurrentTotal >= m && !isEventMilestoneResolved(m)
    );
    if (hasUndetectedMilestoneCrossing) return;
    const lastCompDateStr = getLastCompletionGameDate();
    // 2. 累計はあるが完了日がない場合（移行期用）、今日を基準日として保存して終了
    if (!lastCompDateStr) {
        saveLastCompletionGameDate();
        return;
    }

    const todayStr = getGameDate();
    // 3. 今日すでに達成済みなら判定不要
    if (todayStr === lastCompDateStr) return;

    // 4. 日付文字列同士の差分を計算（仕様書 2-3：getGameDateの文字列を基準にする）
    const todayDate = new Date(todayStr);
    const lastDate  = new Date(lastCompDateStr);
    const diffTime  = todayDate.getTime() - lastDate.getTime();
    const diffDays  = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    // 5. 2日以上の差があればサボり確定（当日未完了はペナルティ対象外）
    if (diffDays >= 2) {
        // 重要：新たなサボりが確定したため、未読の段階2フラグを破棄 (仕様書 6-1)
        setIsWaitingForRecoveryPhase2(false);
localStorage.removeItem('recoveryFollowUpFixedDialogue'); localStorage.removeItem('recoveryFollowUpTalkShown'); localStorage.removeItem('recoveryFollowUpShownAt');
        // 放置日数を保存（diffDaysから1を引いた実サボり日数）(仕様書 3-3)
        const abandonDays = diffDays - 1;
        setAbandonDays(abandonDays);

        // 6. 日数に応じたレベルスキップ適用 (仕様書 3-1, 3-2)
        if (diffDays >= 11) {
            setMobuState('onee_lv3');
        } else if (diffDays >= 5) {
            setMobuState('onee_lv2');
        } else {
            setMobuState('onee_lv1');
        }
                    localStorage.removeItem('saboriPendingDialogue');
            localStorage.removeItem('saboriShownDate');
        console.log(`サボり判定確定: 差分${diffDays}日（サボり${abandonDays}日）。状態: ${getMobuState()}`);
    }
}

// ===============================================
// Phase 5-1.5: プロフィール画面の演出管理
// ===============================================

/**

プロフィール画面(B-3)の特定の演出が再生済みかどうかをチェックする

@param {number} milestoneToCheck - チェックしたい達成回数 (例: 10, 20)

@returns {boolean} - 再生済みならtrue, まだならfalse
*/
function hasProfileRewardBeenSeen(milestoneToCheck) {
const seenRewards = JSON.parse(localStorage.getItem('profileRewardsSeen') || '[]');
return seenRewards.includes(milestoneToCheck);
}

/**

プロフィール画面(B-3)の特定の演出を「再生済み」として記録する

@param {number} milestoneToMark - 「再生済み」として記録したい達成回数 (例: 10, 20)
*/
function markProfileRewardAsSeen(milestoneToMark) {
const seenRewards = JSON.parse(localStorage.getItem('profileRewardsSeen') || '[]');
if (!seenRewards.includes(milestoneToMark)) {
seenRewards.push(milestoneToMark);
localStorage.setItem('profileRewardsSeen', JSON.stringify(seenRewards));
console.log(`プロフィール演出 ${milestoneToMark}回目を「再生済み」として記録しました。`);
}
}
// ===============================================
// Phase 5-3: 2周目ループ処理
// ===============================================

/**
 * アプリの全ユーザーデータをリセットする
 */
function resetAllData() {
    console.log("全データをリセットします...");
    // userId と loopCount 以外の全てのデータを localStorage から削除
    const userId = localStorage.getItem('userId');
    const loopCount = parseInt(localStorage.getItem('loopCount') || '0', 10);
    const purchaseKeyVerified = localStorage.getItem('purchaseKeyVerified');
    const deviceToken = localStorage.getItem('deviceToken');
    const deviceInvalidated = localStorage.getItem('deviceInvalidated');
    localStorage.clear();
    localStorage.setItem('userId', userId);
    if (purchaseKeyVerified !== null) {
        localStorage.setItem('purchaseKeyVerified', purchaseKeyVerified);
    }
    if (deviceToken !== null) {
        localStorage.setItem('deviceToken', deviceToken);
    }
    if (deviceInvalidated !== null) {
        localStorage.setItem('deviceInvalidated', deviceInvalidated);
    }
        import('./firebase-config.js').then(({ deleteClearDateFromFirestore }) => {
        deleteClearDateFromFirestore();
    });
    localStorage.setItem('loopCount', (loopCount + 1).toString());
    console.log("データのリセットが完了しました。周回数:", loopCount + 1);
}

// ===============================================
// カレンダー用：達成日の記録管理
// ===============================================

function getAchievementLog() {
    return JSON.parse(localStorage.getItem('achievementLog') || '{}');
}

// ===============================================
// STEP 1: 朝4時リセット基準の日付取得
// ===============================================

function getGameDate() {
    const now = new Date();
    const gameNow = new Date(now.getTime());
    if (gameNow.getHours() < 4) {
        gameNow.setDate(gameNow.getDate() - 1);
    }

    const y = gameNow.getFullYear();
    const m = String(gameNow.getMonth() + 1).padStart(2, '0');
    const d = String(gameNow.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// ===============================================
// STEP 1-B: 既存関数の日付取得を getGameDate() に置き換え
// ===============================================

// recordTodayAchievement を上書き
function recordTodayAchievement(count) {
    const today = getGameDate();
    const data = JSON.parse(localStorage.getItem('achievementLog') || '{}');
    const existing = data[today] || 0;
    data[today] = Math.min(existing + count, 3);
    localStorage.setItem('achievementLog', JSON.stringify(data));
}

// ===============================================
// STEP 1-C: completedToday の保存・取得・リセット
// ===============================================

function saveCompletedToday(taskIndices) {
    const data = {
        date: getGameDate(),
        taskIndices: taskIndices
    };
    localStorage.setItem('completedToday', JSON.stringify(data));
}

function getCompletedToday() {
    const raw = localStorage.getItem('completedToday');
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (data.date !== getGameDate()) {
        localStorage.removeItem('completedToday');
        return null;
    }
    return data;
}

// ===============================================
// マイルストーンイベント：招待済・視聴済フラグ管理
// ===============================================
function saveCafeExitTime(milestone) {
    const key = 'cafeExitTime_' + milestone;
    localStorage.setItem(key, Date.now().toString());
}

function getCafeExitTime(milestone) {
    const key = 'cafeExitTime_' + milestone;
    const val = localStorage.getItem(key);
    return val ? parseInt(val, 10) : null;
}

function clearCafeExitTime(milestone) {
    const key = 'cafeExitTime_' + milestone;
    localStorage.removeItem(key);
}

// ===============================================
// 復帰バナー管理
// ===============================================

function getReturnBannerLog(milestone) {
    const key = 'returnBannerLog_' + milestone;
    return JSON.parse(localStorage.getItem(key) || '{"date":"","count":0,"lastTime":0,"shownIndices":[]}');
}

function saveReturnBannerLog(milestone, log) {
    const key = 'returnBannerLog_' + milestone;
    localStorage.setItem(key, JSON.stringify(log));
}

function resetReturnBannerLog(milestone) {
    const key = 'returnBannerLog_' + milestone;
    localStorage.removeItem(key);
}
// ===============================================
// 復帰バナー：セリフデータ
// ===============================================
const returnBannerDialogues = {
    ver1: [
        '（ユーザー名）、今どの辺りですか？気を付けてお越しくださいね！',
        'いつもの席、空けてありますのでゆっくりお越しください😊'
    ],
    ver2: [
        '（ユーザー名）、今こちらに向かってますか？道中気をつけてくださいね！',
        '（ユーザー名）、いつものお気に入りの席、空けて待ってますね。急がなくて大丈夫です👍'
    ],
    ver3: [
        '今どの辺り？急がなくて大丈夫だから、気を付けて来てね',
        '（ユーザー名）お気に入りのカップ、今日も準備して待ってます✨'
    ],
    ver4: [
        '（ユーザー名）、今向かってくれてる？つい、カフェのドアの方ばっかり見てるよ😄',
        '（ユーザー名）、早く会いたいな。なんか急がせてるみたいでごめん!ゆっくり気を付けて来てね！'
    ]
};

function showReturnBannerIfNeeded() {
    const activeScreen = document.querySelector('.screen.active');
    if (activeScreen && activeScreen.id === 'screen-cafe') return false;
    const milestones = [10, 20, 30, 40];
    for (const m of milestones) {
        if (!shouldShowReturnBanner(m)) continue;

        const nickname = localStorage.getItem('nickname') || 'あなた';
        const ver = getMobuVersion();
        const dialogues = returnBannerDialogues[ver];
        if (!dialogues) continue;

              const raw = dialogues[0];
        const message = raw.replace(/（ユーザー名）/g, nickname);
  showFakeNotification('モブ君', message, getMobuIconSrc(), 'return_banner', m);
        return true;
    }
    return false;
}
function shouldShowReturnBanner(milestone) {
    if (!getIsInvited(milestone) || isEventMilestoneResolved(milestone)) return false;
    if (localStorage.getItem('talkAbandonRescueBackLeft') === String(milestone)) return false;
    const exitTime = getCafeExitTime(milestone);
    if (!exitTime) return false;

    return true;
}

function markReturnBannerAsShown(milestone) {
    const log = getReturnBannerLog(milestone);
    const today = getGameDate();
    const isSameDay = (log.date === today);
    log.count = (isSameDay ? log.count : 0) + 1;
    log.date = today;
    log.lastTime = Date.now();
    saveReturnBannerLog(milestone, log);
}
function resetReturnBannerLogIfNeeded(milestone) {
    const log = getReturnBannerLog(milestone);
    const today = getGameDate();
    if (log.date && log.date !== today) {
        resetReturnBannerLog(milestone);
        console.log(`[復帰バナー] milestone ${milestone} のログを朝4時基準でリセットしました`);
    }
}
function setIsInvited(milestone, value) {
    const key = 'isInvited_' + milestone;
    localStorage.setItem(key, value ? 'true' : 'false');
}

function getIsInvited(milestone) {
    const key = 'isInvited_' + milestone;
    return localStorage.getItem(key) === 'true';
}

function setIsWatched(milestone, value) {
    const key = 'isWatched_' + milestone;
    localStorage.setItem(key, value ? 'true' : 'false');
}

function getIsWatched(milestone) {
    const key = 'isWatched_' + milestone;
    return localStorage.getItem(key) === 'true';
}

function isEventMilestoneResolved(milestone) {
    if (milestone === 40) {
        return localStorage.getItem('isEndingViewed') === 'true';
    }
    return getIsWatched(milestone);
}

function hasPendingUnwatchedEvent() {
    return [10, 20, 30, 40].some(milestone => getIsInvited(milestone) && !isEventMilestoneResolved(milestone));
}

function isEpilogueReadyPending() {
    if (getTotalTasksCompleted() < 40) return false;
    return localStorage.getItem('isEndingViewed') !== 'true';
}
function isEndingFullyCleared() {
    if (getTotalTasksCompleted() < 40) return false;
    const milestones = [10, 20, 30, 40];
    return milestones.every(m => hasProfileRewardBeenSeen(m));
}
function setEpilogueInProgress(value) {
    if (value) {
        localStorage.setItem('epilogueInProgress', 'true');
    } else {
        localStorage.removeItem('epilogueInProgress');
    }
}
function getEpilogueInProgress() {
    return localStorage.getItem('epilogueInProgress') === 'true';
}
function getMobuIconSrc() {
    const state = getMobuState();
    const version = getMobuVersion();
    const verNum = version.replace('ver', '');

    if (state === 'normal') {
        return `assets/images/icons/mobu_icon_v${verNum}.webp`;
    } else {
        return `assets/images/icons/mobu_icon_onee_v${verNum}.webp`;
    }
}