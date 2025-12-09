// ================================
// 定数
// ================================
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const PADDLE_WIDTH = 12;
const PADDLE_HEIGHT = 80;
const PADDLE_MARGIN = 26;
const BALL_SIZE = 12;

const MAX_SCORE = 5;

const MODE_1P = "1P";
const MODE_2P = "2P";

const DIFFICULTY_EASY = "EASY";
const DIFFICULTY_NORMAL = "NORMAL";
const DIFFICULTY_HARD = "HARD";

const STATE_MENU = "MENU";
const STATE_DIFFICULTY = "DIFFICULTY";
const STATE_READY = "READY";
const STATE_PLAYING = "PLAYING";
const STATE_PAUSED = "PAUSED";
const STATE_RESULT = "RESULT";

// ================================
// ゲーム状態
// ================================
let mode = null; // "1P" | "2P"
let difficulty = DIFFICULTY_NORMAL; // "EASY" | "NORMAL" | "HARD"
let running = false; // requestAnimationFrame を回すかどうか
let gameState = STATE_MENU;
let pausedFromState = STATE_PLAYING; // 一時停止前の状態（READY または PLAYING）

const keys = {
  ArrowUp: false,
  ArrowDown: false,
  w: false,
  s: false,
  W: false,
  S: false,
};

const state = {
  ballX: WIDTH / 2,
  ballY: HEIGHT / 2,
  ballVX: 0,
  ballVY: 0,

  leftY: HEIGHT / 2 - PADDLE_HEIGHT / 2,
  rightY: HEIGHT / 2 - PADDLE_HEIGHT / 2,

  leftScore: 0,
  rightScore: 0,
};

// CPUの反応遅延用：過去のボール位置を保存（フレーム単位）
const cpuBallHistory = [];
const CPU_HISTORY_SIZE = 10; // 最大10フレーム分保存（約0.17秒、60FPS想定）

// READY 状態での次ラウンド開始時のボール速度（PLAYINGに移るときに適用）
let nextBallVX = 0;
let nextBallVY = 0;

// ハードモード用：予測軌道の状態
let paddleHitCount = 0; // パドル衝突回数
let showPredictionTrajectory = false; // 予測軌道を表示するか

// ================================
// DOM 要素
// ================================
const menuEl = document.getElementById("menu");
const difficultyMenuEl = document.getElementById("difficulty-menu");
const overlayEl = document.getElementById("overlay");
const resultTextEl = document.getElementById("result-text");
const btn1P = document.getElementById("btn-1p");
const btn2P = document.getElementById("btn-2p");
const btnQuit = document.getElementById("btn-quit");
const btnEasy = document.getElementById("btn-easy");
const btnNormal = document.getElementById("btn-normal");
const btnHard = document.getElementById("btn-hard");
const btnBackMode = document.getElementById("btn-back-mode");
const btnRetry = document.getElementById("btn-retry");
const btnBackMenu = document.getElementById("btn-back-menu");
const pauseOverlayEl = document.getElementById("pause-overlay");
const btnResume = document.getElementById("btn-resume");
const btnPauseBackMenu = document.getElementById("btn-pause-back-menu");

// ================================
// メニュー制御
// ================================
btn1P.addEventListener("click", () => {
  mode = MODE_1P;
  showDifficultyMenu();
});

btn2P.addEventListener("click", () => {
  mode = MODE_2P;
  startGame();
});

btnQuit.addEventListener("click", () => {
  window.close();
});

btnEasy.addEventListener("click", () => {
  difficulty = DIFFICULTY_EASY;
  startGame();
});

btnNormal.addEventListener("click", () => {
  difficulty = DIFFICULTY_NORMAL;
  startGame();
});

btnHard.addEventListener("click", () => {
  difficulty = DIFFICULTY_HARD;
  startGame();
});

btnBackMode.addEventListener("click", () => {
  hideDifficultyMenu();
  showMenu();
});

btnRetry.addEventListener("click", () => {
  overlayEl.classList.add("hidden");
  resetScores();
  prepareRound(true);
  if (!running) {
    running = true;
    requestAnimationFrame(loop);
  }
});

btnBackMenu.addEventListener("click", () => {
  overlayEl.classList.add("hidden");
  showMenu();
});

function showMenu() {
  running = false;
  gameState = STATE_MENU;
  mode = null;
  difficulty = DIFFICULTY_NORMAL;
  menuEl.style.display = "flex";
  difficultyMenuEl.classList.add("hidden");
  clearScreen();
}

function hideMenu() {
  menuEl.style.display = "none";
}

function showDifficultyMenu() {
  gameState = STATE_DIFFICULTY;
  menuEl.style.display = "none";
  difficultyMenuEl.classList.remove("hidden");
}

function hideDifficultyMenu() {
  difficultyMenuEl.classList.add("hidden");
}

// ================================
// 入力
// ================================
window.addEventListener("keydown", (e) => {
  // スペースキーでラウンド開始・継続
  if (e.key === " " || e.key === "Spacebar") {
    if (gameState === STATE_READY) {
      startPlayingFromReady();
    }
    e.preventDefault();
    return;
  }

  // ESC で一時停止
  if (e.key === "Escape") {
    if (gameState === STATE_PLAYING || gameState === STATE_READY) {
      pausedFromState = gameState;
      gameState = STATE_PAUSED;
      pauseOverlayEl.classList.remove("hidden");
    }
    e.preventDefault();
    return;
  }

  if (e.key in keys) {
    keys[e.key] = true;
    e.preventDefault();
  }
});

window.addEventListener("keyup", (e) => {
  if (e.key in keys) {
    keys[e.key] = false;
    e.preventDefault();
  }
});

btnResume.addEventListener("click", () => {
  pauseOverlayEl.classList.add("hidden");
  // 一時停止前の状態に戻す（READY または PLAYING）
  if (mode !== null && gameState === STATE_PAUSED) {
    gameState = pausedFromState;
  }
});

btnPauseBackMenu.addEventListener("click", () => {
  pauseOverlayEl.classList.add("hidden");
  showMenu();
});

// ================================
// ゲーム開始・リセット
// ================================
function resetScores() {
  state.leftScore = 0;
  state.rightScore = 0;
}

function resetPositions() {
  state.leftY = HEIGHT / 2 - PADDLE_HEIGHT / 2;
  state.rightY = HEIGHT / 2 - PADDLE_HEIGHT / 2;
  state.ballX = WIDTH / 2;
  state.ballY = HEIGHT / 2;
  // CPUの履歴もリセット
  cpuBallHistory.length = 0;
  // 予測軌道の状態もリセット
  paddleHitCount = 0;
  showPredictionTrajectory = false;
}

function startGame() {
  hideMenu();
  hideDifficultyMenu();
  overlayEl.classList.add("hidden");
  pauseOverlayEl.classList.add("hidden");
  resetScores();
  prepareRound(true);
  if (!running) {
    running = true;
    requestAnimationFrame(loop);
  }
}

function prepareRound(resetScore) {
  if (resetScore) {
    resetScores();
  }

  resetPositions();

  const dir = Math.random() < 0.5 ? -1 : 1;
  const angle = (Math.random() * 0.4 - 0.2) * Math.PI; // -0.2π〜0.2π くらい
  
  // 難易度に応じたボール速度
  let speed;
  if (mode === MODE_1P) {
    if (difficulty === DIFFICULTY_EASY) {
      speed = 3; // イージー：遅い
    } else if (difficulty === DIFFICULTY_NORMAL) {
      speed = 4; // ノーマル：通常
    } else { // HARD
      speed = 4; // ハード：通常（速度は同じだがCPUが賢い）
    }
  } else {
    speed = 4; // 2Pモードは常に通常速度
  }
  
  nextBallVX = Math.cos(angle) * speed * dir;
  nextBallVY = Math.sin(angle) * speed;

  // READY 状態ではボールは静止
  state.ballVX = 0;
  state.ballVY = 0;
  gameState = STATE_READY;
}

function startPlayingFromReady() {
  if (gameState !== STATE_READY) return;
  state.ballVX = nextBallVX;
  state.ballVY = nextBallVY;
  gameState = STATE_PLAYING;
}

// ================================
// 描画
// ================================
function clearScreen() {
  ctx.fillStyle = "#020617";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function drawNet() {
  ctx.strokeStyle = "rgba(148,163,184,0.5)";
  ctx.setLineDash([10, 10]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(WIDTH / 2, 20);
  ctx.lineTo(WIDTH / 2, HEIGHT - 20);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawPaddles() {
  const gradientLeft = ctx.createLinearGradient(
    PADDLE_MARGIN,
    0,
    PADDLE_MARGIN + PADDLE_WIDTH,
    0
  );
  gradientLeft.addColorStop(0, "#38bdf8");
  gradientLeft.addColorStop(1, "#0ea5e9");

  const gradientRight = ctx.createLinearGradient(
    WIDTH - PADDLE_MARGIN - PADDLE_WIDTH,
    0,
    WIDTH - PADDLE_MARGIN,
    0
  );
  gradientRight.addColorStop(0, "#22c55e");
  gradientRight.addColorStop(1, "#16a34a");

  // 左
  ctx.fillStyle = gradientLeft;
  ctx.fillRect(
    PADDLE_MARGIN,
    state.leftY,
    PADDLE_WIDTH,
    PADDLE_HEIGHT
  );

  // 右
  ctx.fillStyle = gradientRight;
  ctx.fillRect(
    WIDTH - PADDLE_MARGIN - PADDLE_WIDTH,
    state.rightY,
    PADDLE_WIDTH,
    PADDLE_HEIGHT
  );
}

function drawBall() {
  const gradient = ctx.createRadialGradient(
    state.ballX - 2,
    state.ballY - 2,
    2,
    state.ballX,
    state.ballY,
    BALL_SIZE
  );
  gradient.addColorStop(0, "#e5e7eb");
  gradient.addColorStop(1, "#60a5fa");

  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(state.ballX, state.ballY, BALL_SIZE / 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawScore() {
  ctx.font = "32px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#e5e7eb";
  ctx.fillText(state.leftScore, WIDTH / 2 - 40, 20);
  ctx.fillText(state.rightScore, WIDTH / 2 + 40, 20);
}

function drawPredictionTrajectory() {
  if (!showPredictionTrajectory) return;
  
  // ボールが左に向かっていない場合は描画しない
  if (state.ballVX >= 0) return;
  
  // 予測軌道の線を描画
  ctx.strokeStyle = "rgba(239, 68, 68, 0.6)"; // 半透明の赤色
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]); // 点線
  ctx.beginPath();
  
  // シミュレーション用の変数
  let simX = state.ballX;
  let simY = state.ballY;
  let simVX = state.ballVX;
  let simVY = state.ballVY;
  
  // ボールの現在位置から開始
  ctx.moveTo(simX, simY);
  
  // 左壁に到達するまでシミュレーション
  const maxSteps = 1000;
  for (let step = 0; step < maxSteps; step++) {
    // 左壁に到達したかチェック
    if (simX <= 0) {
      ctx.lineTo(0, simY);
      break;
    }
    
    // 次の位置を計算
    const nextX = simX + simVX;
    const nextY = simY + simVY;
    
    // 上下の壁での反射をチェック
    let hitWall = false;
    if (nextY < BALL_SIZE / 2) {
      // 上壁で反射
      const t = (BALL_SIZE / 2 - simY) / simVY;
      const wallX = simX + simVX * t;
      const wallY = BALL_SIZE / 2;
      ctx.lineTo(wallX, wallY);
      simX = wallX;
      simY = wallY;
      simVY = -simVY;
      hitWall = true;
    } else if (nextY > HEIGHT - BALL_SIZE / 2) {
      // 下壁で反射
      const t = (HEIGHT - BALL_SIZE / 2 - simY) / simVY;
      const wallX = simX + simVX * t;
      const wallY = HEIGHT - BALL_SIZE / 2;
      ctx.lineTo(wallX, wallY);
      simX = wallX;
      simY = wallY;
      simVY = -simVY;
      hitWall = true;
    } else {
      // 壁に当たらない場合は次の位置へ
      simX = nextX;
      simY = nextY;
    }
    
    // 壁に当たった場合は次のフレームから続ける
    if (!hitWall) {
      ctx.lineTo(simX, simY);
    }
  }
  
  ctx.stroke();
  ctx.setLineDash([]); // 点線をリセット
}

function predictBallTrajectory() {
  // ボールが左側の壁（x=0）に当たるY座標を計算
  if (state.ballVX >= 0) return null; // 左に向かっていない場合は予測しない
  
  // シミュレーション用の変数
  let simX = state.ballX;
  let simY = state.ballY;
  let simVX = state.ballVX;
  let simVY = state.ballVY;
  
  // 左壁に到達するまでシミュレーション（最大1000フレーム）
  const maxSteps = 1000;
  for (let step = 0; step < maxSteps; step++) {
    // 左壁に到達したかチェック
    if (simX <= 0) {
      return clamp(simY, 0, HEIGHT);
    }
    
    // 次の位置を計算
    simX += simVX;
    simY += simVY;
    
    // 上下の壁での反射
    if (simY < BALL_SIZE / 2) {
      simY = BALL_SIZE / 2;
      simVY = -simVY;
    } else if (simY > HEIGHT - BALL_SIZE / 2) {
      simY = HEIGHT - BALL_SIZE / 2;
      simVY = -simVY;
    }
  }
  
  // 最大ステップ数に達した場合は現在のY座標を返す
  return clamp(simY, 0, HEIGHT);
}

function render() {
  clearScreen();
  drawNet();
  drawPaddles();
  drawBall();
  drawScore();
  drawPredictionTrajectory();
}

// ================================
// 更新処理
// ================================
function update() {
  // パドル操作（READY と PLAYING で有効）
  const paddleSpeed = 7;

  if (mode === MODE_1P) {
    // 1P: 矢印キーで左パドル
    if (keys.ArrowUp) state.leftY -= paddleSpeed;
    if (keys.ArrowDown) state.leftY += paddleSpeed;

    // CPU: 右パドル（試合中のみ動かす）
    if (gameState === STATE_PLAYING) {
      cpuUpdate();
    }
  } else if (mode === MODE_2P) {
    // 左：W / S
    if (keys.w || keys.W) state.leftY -= paddleSpeed;
    if (keys.s || keys.S) state.leftY += paddleSpeed;

    // 右：矢印キー
    if (keys.ArrowUp) state.rightY -= paddleSpeed;
    if (keys.ArrowDown) state.rightY += paddleSpeed;
  }

  // 画面外に出ないように
  state.leftY = clamp(state.leftY, 10, HEIGHT - PADDLE_HEIGHT - 10);
  state.rightY = clamp(state.rightY, 10, HEIGHT - PADDLE_HEIGHT - 10);

  // PLAYING 以外（READY / PAUSED / MENU / RESULT）ではここで終了（ボールやスコアの更新はしない）
  if (gameState !== STATE_PLAYING) {
    return;
  }

  // ボール移動
  state.ballX += state.ballVX;
  state.ballY += state.ballVY;

  // 上下壁との衝突
  if (state.ballY < BALL_SIZE / 2 || state.ballY > HEIGHT - BALL_SIZE / 2) {
    state.ballVY *= -1;
    state.ballY = clamp(state.ballY, BALL_SIZE / 2, HEIGHT - BALL_SIZE / 2);
  }

  // パドルとの衝突
  const collisionResult = checkPaddleCollision();

  // ハードモード：予測印の処理
  if (mode === MODE_1P && difficulty === DIFFICULTY_HARD) {
    // 衝突回数をカウント
    if (collisionResult === "left" || collisionResult === "right") {
      paddleHitCount++;
    }
    
    // CPUがボールを打ち返したタイミングで予測軌道を表示
    if (collisionResult === "right" && state.ballVX < 0) {
      // CPUが打ち返して左に向かっている
      // 10回以上衝突している場合のみ予測軌道を表示
      if (paddleHitCount >= 10) {
        showPredictionTrajectory = true;
      }
    }
    
    // プレイヤーがボールを打ち返したら軌道を消す
    if (collisionResult === "left") {
      showPredictionTrajectory = false;
    }
  }

  // 左右に抜けたら得点
  if (state.ballX < 0) {
    // 右の得点
    state.rightScore += 1;
    onScore();
  } else if (state.ballX > WIDTH) {
    // 左の得点
    state.leftScore += 1;
    onScore();
  }
}

function cpuUpdate() {
  // 現在のボール位置を履歴に追加
  cpuBallHistory.push({ x: state.ballX, y: state.ballY });
  if (cpuBallHistory.length > CPU_HISTORY_SIZE) {
    cpuBallHistory.shift(); // 古い履歴を削除
  }

  const centerY = state.rightY + PADDLE_HEIGHT / 2;
  let targetY = state.ballY;
  let maxSpeed = 6;
  let errorRange = 40; // ブレの範囲
  let reactionDelay = 0; // 反応遅延（フレーム数）
  let reactionThreshold = 4; // 反応閾値

  if (difficulty === DIFFICULTY_EASY) {
    // イージー：あまり賢くない（大きなブレ、遅い反応）
    errorRange = 90;
    maxSpeed = 4;
    reactionDelay = 8; // 約0.13秒遅延（60FPS想定）
    reactionThreshold = 8; // 大きな閾値（反応が鈍い）
    targetY = state.ballY + (Math.random() - 0.5) * errorRange;
  } else if (difficulty === DIFFICULTY_NORMAL) {
    // ノーマル：そこそこの賢さ（中程度のブレ）
    errorRange = 70;
    maxSpeed = 6;
    reactionDelay = 4; // 約0.07秒遅延
    reactionThreshold = 5; // 中程度の閾値
    targetY = state.ballY + (Math.random() - 0.5) * errorRange;
  } else { // HARD
    // ハード：とても賢い（小さなブレ、予測もする）
    errorRange = 30;
    maxSpeed = 7;
    reactionDelay = 1; // ほぼ即座に反応
    reactionThreshold = 3; // 小さな閾値（敏感に反応）
    // ボールが近づいている場合は予測して動く
    if (state.ballVX > 0) { // ボールが右側に来ている
      const timeToReach = (WIDTH - PADDLE_MARGIN - PADDLE_WIDTH - state.ballX) / state.ballVX;
      if (timeToReach > 0 && timeToReach < 2) {
        targetY = state.ballY + state.ballVY * timeToReach;
      }
    }
    targetY = targetY + (Math.random() - 0.5) * errorRange;
  }

  // 反応遅延を適用：過去のボール位置を使用
  if (reactionDelay > 0 && cpuBallHistory.length > reactionDelay) {
    const delayedBall = cpuBallHistory[cpuBallHistory.length - 1 - reactionDelay];
    targetY = delayedBall.y + (targetY - state.ballY); // 遅延位置を基準に誤差を加算
  }

  if (centerY < targetY - reactionThreshold) {
    state.rightY += maxSpeed;
  } else if (centerY > targetY + reactionThreshold) {
    state.rightY -= maxSpeed;
  }
}

function checkPaddleCollision() {
  // 難易度に応じた加速率を取得
  let speedMultiplier = 1.05; // デフォルト（2Pモード用）
  if (mode === MODE_1P) {
    if (difficulty === DIFFICULTY_EASY) {
      speedMultiplier = 1.02; // イージー：ゆっくり加速
    } else if (difficulty === DIFFICULTY_NORMAL) {
      speedMultiplier = 1.05; // ノーマル：通常の加速
    } else { // HARD
      speedMultiplier = 1.08; // ハード：速く加速
    }
  }

  let collisionResult = null; // "left" | "right" | null

  // 左パドル
  const leftX = PADDLE_MARGIN + PADDLE_WIDTH;
  if (
    state.ballX - BALL_SIZE / 2 <= leftX &&
    state.ballX > PADDLE_MARGIN && // 裏側から当たらないように
    state.ballY >= state.leftY &&
    state.ballY <= state.leftY + PADDLE_HEIGHT
  ) {
    // 衝突位置によって反射角を変える
    const hitPos = (state.ballY - state.leftY - PADDLE_HEIGHT / 2) / (PADDLE_HEIGHT / 2);
    const maxAngle = (Math.PI / 3); // 60度
    const angle = hitPos * maxAngle;
    const speed = Math.hypot(state.ballVX, state.ballVY) * speedMultiplier;

    state.ballVX = Math.cos(angle) * speed;
    state.ballVY = Math.sin(angle) * speed;

    state.ballX = leftX + BALL_SIZE / 2 + 1;
    collisionResult = "left";
  }

  // 右パドル
  const rightX = WIDTH - PADDLE_MARGIN - PADDLE_WIDTH;
  if (
    state.ballX + BALL_SIZE / 2 >= rightX &&
    state.ballX < WIDTH - PADDLE_MARGIN &&
    state.ballY >= state.rightY &&
    state.ballY <= state.rightY + PADDLE_HEIGHT
  ) {
    const hitPos = (state.ballY - state.rightY - PADDLE_HEIGHT / 2) / (PADDLE_HEIGHT / 2);
    const maxAngle = (Math.PI / 3);
    const angle = hitPos * maxAngle;
    const speed = Math.hypot(state.ballVX, state.ballVY) * speedMultiplier;

    state.ballVX = -Math.cos(angle) * speed;
    state.ballVY = Math.sin(angle) * speed;

    state.ballX = rightX - BALL_SIZE / 2 - 1;
    collisionResult = "right";
  }
  
  return collisionResult;
}

function onScore() {
  // 勝利チェック
  if (state.leftScore >= MAX_SCORE || state.rightScore >= MAX_SCORE) {
    gameState = STATE_RESULT;
    running = false;
    const leftWin = state.leftScore > state.rightScore;
    if (mode === MODE_1P) {
      resultTextEl.textContent = leftWin ? "YOU WIN!" : "YOU LOSE...";
    } else {
      resultTextEl.textContent = leftWin ? "LEFT PLAYER WIN!" : "RIGHT PLAYER WIN!";
    }
    overlayEl.classList.remove("hidden");
  } else {
    // ラウンド継続：スコアは維持したまま READY 状態へ（スペースで再開）
    prepareRound(false);
  }
}

// ================================
// メインループ
// ================================
function loop() {
  if (!running) return;

  update();
  render();
  requestAnimationFrame(loop);
}

// ================================
// ユーティリティ
// ================================
function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

// 初期状態
showMenu();
render();


