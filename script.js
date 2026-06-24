const canvas = document.getElementById('sim-canvas');
  const ctx = canvas.getContext('2d');
  const container = document.getElementById('main-container');
  const stepNumEl = document.getElementById('step-num');
  const stepNameEl = document.getElementById('step-name');
  const actionPrompt = document.getElementById('action-prompt');
  const feedbackBox = document.getElementById('feedback-box');
  const btnPrev = document.getElementById('btn-prev');
  const btnReset = document.getElementById('btn-reset');

  const meltSlider = document.getElementById('melt-slider');
  const moldSlider = document.getElementById('mold-slider');
  const meltHint = document.getElementById('melt-hint');
  const moldHint = document.getElementById('mold-hint');

  // 粒子系统引擎
  let particles = [];
  function createParticle(x, y, type) {
    let count = type === 'steam' ? 2 : 4;
    for(let i=0; i<count; i++) {
      particles.push({
        x: x + (Math.random()*16-8), y: y + (Math.random()*10-5),
        vx: type === 'spark' ? (Math.random()*3-1.5) : (Math.random()*2-1),
        vy: type === 'spark' ? -Math.random()*3-1 : -Math.random()*2 - 0.5,
        alpha: 1, size: type === 'steam' ? Math.random()*8+4 : Math.random()*3+1, type: type
      });
    }
  }

  function triggerShake(type) {
    container.classList.remove('shake-light', 'shake-heavy');
    void container.offsetWidth;
    container.classList.add(type);
  }

  // 动态温度与缺陷提示
  function updateTempHints() {
    let meltT = parseInt(meltSlider.value);
    let moldT = parseInt(moldSlider.value);
    document.getElementById('melt-val').innerText = meltT + "°C";
    document.getElementById('mold-val').innerText = moldT + "°C";

    if (meltT < 600) { meltHint.className='temp-hint hint-err'; meltHint.innerText='⚠️ 温度过低！极易产生冷隔。'; }
    else if (meltT > 750) { meltHint.className='temp-hint hint-err'; meltHint.innerText='⚠️ 温度过高！易粘模并损伤模具。'; }
    else { meltHint.className='temp-hint hint-good'; meltHint.innerText='✅ 最佳流动状态。'; }

    if (moldT < 150) { moldHint.className='temp-hint hint-err'; moldHint.innerText='⚠️ 模温过冷！铝液接触即液相线凝固。'; }
    else if (moldT > 280) { moldHint.className='temp-hint hint-err'; moldHint.innerText='⚠️ 模温过热！零件难以定型且易拉伤。'; }
    else { moldHint.className='temp-hint hint-good'; moldHint.innerText='✅ 冷却效率与成型窗口极佳。'; }
  }
  meltSlider.oninput = updateTempHints; moldSlider.oninput = updateTempHints;

  // 全局工艺状态变量
  let step = 1, moldOpenDist = 140, ladleTilt = 0, chamberLevel = 0, pistonPush = 0, cavityFill = 0;
  let holdCoolProgress = 0, partTemp = 1.0, ejectDist = 0, partDroppedY = 0, partIsDropped = false, defectResult = 'none';
  let isDragging = false, dragStartX = 0, dragStartY = 0, progressVal = 0;

  const stepInfo = [
    { name: "锁紧合模", prompt: "拖住<b style='color:#0ea5e9'>左侧动模座</b>，向右滑动，直至模具完全合拢闭合。" },
    { name: "浇注配汤", prompt: "拖住<b style='color:#0ea5e9'>上方给汤勺</b>，向右上方拖动，使其沿边缘旋转倾倒铝液。" },
    { name: "高压压射", prompt: "拖住<b style='color:#0ea5e9'>右侧压射冲头</b>，向左快速推入，将铝液射入型腔。" },
    { name: "保压与冷却", prompt: "点击并<b style='color:#0ea5e9'>长按模具中心</b>，模拟保压补缩并等待冷却水带走热量。" },
    { name: "退让开模", prompt: "拖住<b style='color:#0ea5e9'>左侧动模座</b>，向左拉开，带出已固化的铸件。" },
    { name: "顶出脱模", prompt: "拖住<b style='color:#0ea5e9'>左侧背部顶针板</b>，向右滑动，将紧包在模芯上的铸件顶落。" }
  ];

  // 基准坐标
  const fixedPlatenX = 500; const rightDieX = fixedPlatenX - 70;
  let leftDieX = rightDieX - 60 - moldOpenDist, movingPlatenX = leftDieX - 60;

  // ================= 主渲染循环 =================
  function drawScene() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f0f2f5'; ctx.fillRect(0, 0, canvas.width, canvas.height);

    leftDieX = rightDieX - 60 - moldOpenDist; movingPlatenX = leftDieX - 60;

    const strokeColor = '#334155', platenColor = '#e2ece9', dieColor = '#a0aab2', tieBarColor = '#64748b';
    ctx.lineWidth = 2; ctx.strokeStyle = strokeColor;

    // 🔥 核心修复：色彩材质系统。高温为亮青色，冷却后变为深工业灰
    let r = Math.floor(100 + (partTemp * (14 - 100)));
    let g = Math.floor(116 + (partTemp * (165 - 116)));
    let b = Math.floor(139 + (partTemp * (233 - 139)));
    const metalColor = `rgb(${r}, ${g}, ${b})`;

    // 1. 动定模板与拉杆
    ctx.fillStyle = tieBarColor;
    ctx.fillRect(movingPlatenX - 40, 140, 500 + moldOpenDist, 10); ctx.fillRect(movingPlatenX - 40, 360, 500 + moldOpenDist, 10);
    ctx.fillStyle = platenColor;
    ctx.fillRect(movingPlatenX, 100, 60, 310); ctx.strokeRect(movingPlatenX, 100, 60, 310);
    ctx.fillRect(fixedPlatenX, 100, 60, 310); ctx.strokeRect(fixedPlatenX, 100, 60, 310);

    // 2. 模具本体与顶出系统
    ctx.fillStyle = dieColor;
    ctx.fillRect(leftDieX, 120, 60, 270); ctx.strokeRect(leftDieX, 120, 60, 270);
    ctx.fillRect(rightDieX, 120, 70, 270); ctx.strokeRect(rightDieX, 120, 70, 270);
    ctx.fillStyle = tieBarColor;
    ctx.fillRect(leftDieX - 40 + ejectDist, 190, 15, 100); ctx.strokeRect(leftDieX - 40 + ejectDist, 190, 15, 100);
    ctx.fillRect(leftDieX - 25 + ejectDist, 210, 45, 6); ctx.strokeRect(leftDieX - 25 + ejectDist, 210, 45, 6);
    ctx.fillRect(leftDieX - 25 + ejectDist, 260, 45, 6); ctx.strokeRect(leftDieX - 25 + ejectDist, 260, 45, 6);

    // 3. 全局透视型腔
    ctx.fillStyle = '#f0f2f5';
    let cavityLeftX = leftDieX + 60;
    ctx.beginPath(); ctx.moveTo(cavityLeftX, 160); ctx.lineTo(cavityLeftX - 20, 180); ctx.lineTo(cavityLeftX - 20, 210); ctx.lineTo(cavityLeftX - 10, 210); ctx.lineTo(cavityLeftX
  - 10, 250); ctx.lineTo(cavityLeftX - 20, 250); ctx.lineTo(cavityLeftX - 20, 270); ctx.lineTo(cavityLeftX, 285); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillRect(rightDieX, 275, 70, 20); ctx.beginPath(); ctx.moveTo(rightDieX, 275); ctx.lineTo(rightDieX + 70, 275); ctx.moveTo(rightDieX, 295); ctx.lineTo(rightDieX + 70,
  295); ctx.stroke();

    // 4. 重构压室 (Chamber)
    ctx.fillStyle = '#d1d5db';
    ctx.beginPath();
    ctx.moveTo(fixedPlatenX, 270); ctx.lineTo(fixedPlatenX + 100, 270);
    ctx.lineTo(fixedPlatenX + 100, 235); ctx.lineTo(fixedPlatenX + 115, 235);
    ctx.lineTo(fixedPlatenX + 115, 270); ctx.lineTo(fixedPlatenX + 155, 270);
    ctx.lineTo(fixedPlatenX + 155, 260); ctx.lineTo(fixedPlatenX + 200, 260);
    ctx.lineTo(fixedPlatenX + 200, 320); ctx.lineTo(fixedPlatenX, 320);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#f0f2f5';
    ctx.fillRect(fixedPlatenX, 280, 200, 30);
    ctx.fillRect(fixedPlatenX + 115, 235, 40, 45);

    // 5. 压射冲头
    let pistonDrawX = fixedPlatenX + 200 - pistonPush;
    ctx.fillStyle = dieColor; ctx.fillRect(pistonDrawX, 282, 120, 26); ctx.strokeRect(pistonDrawX, 282, 120, 26);
    ctx.fillStyle = tieBarColor; ctx.fillRect(pistonDrawX - 25, 282, 25, 26); ctx.strokeRect(pistonDrawX - 25, 282, 25, 26);

    // 6. 压室内的金属液
    if (chamberLevel > 0) {
      ctx.fillStyle = metalColor; let liqH = chamberLevel * 0.28;
      ctx.fillRect(fixedPlatenX, 310 - liqH, Math.max(0, 200 - pistonPush), liqH);
    }

    // 7. 物理支点的旋转倒汤系统
    if (step === 2 || (step === 3 && chamberLevel > 0)) {
      ctx.save();
      ctx.translate(fixedPlatenX + 135, 180);
      ctx.rotate(-ladleTilt * Math.PI / 180);

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(22, 0, 22, 0, Math.PI);
      ctx.fill(); ctx.stroke();
      ctx.fillRect(44, -4, 75, 8);
      ctx.strokeRect(44, -4, 75, 8);
      ctx.restore();

      if (ladleTilt > 10 && chamberLevel < 100) {
        ctx.fillStyle = metalColor;
        let streamH = (310 - (chamberLevel * 0.28)) - 180;
        ctx.fillRect(fixedPlatenX + 130, 180, 10, streamH);
        if(Math.random() > 0.3) createParticle(fixedPlatenX + 135, 180 + streamH, 'spark');
      }
    }

    // 8. 型腔充填与成型铸件展示
    let baseCX = (moldOpenDist === 0) ? rightDieX : leftDieX + 60; ctx.save();
    if (moldOpenDist === 0 && cavityFill > 0) {
      ctx.fillStyle = metalColor;
      ctx.fillRect(rightDieX, 276, 70, 18);
      ctx.beginPath(); ctx.moveTo(baseCX, 160); ctx.lineTo(baseCX - 20, 180); ctx.lineTo(baseCX - 20, 210); ctx.lineTo(baseCX - 10, 210); ctx.lineTo(baseCX - 10, 250);
  ctx.lineTo(baseCX - 20, 250); ctx.lineTo(baseCX - 20, 270); ctx.lineTo(baseCX, 285); ctx.closePath(); ctx.clip();
      let fillY = 285 - (125 * (cavityFill/100));
      ctx.fillRect(baseCX - 25, fillY, 35, 285 - fillY);
    } else if (moldOpenDist > 0 && cavityFill >= 100) {
      let partX = leftDieX + 60 + ejectDist;
      ctx.beginPath(); ctx.moveTo(partX, 160 + partDroppedY); ctx.lineTo(partX - 20, 180 + partDroppedY); ctx.lineTo(partX - 20, 210 + partDroppedY); ctx.lineTo(partX - 10, 210 +
  partDroppedY); ctx.lineTo(partX - 10, 250 + partDroppedY); ctx.lineTo(partX - 20, 250 + partDroppedY); ctx.lineTo(partX - 20, 270 + partDroppedY); ctx.lineTo(partX, 285 +
  partDroppedY); ctx.closePath();
      ctx.fillStyle = metalColor; ctx.fill(); ctx.stroke();

      if (defectResult === 'coldShut') {
        ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(partX-5, 210+partDroppedY); ctx.lineTo(partX-18, 225+partDroppedY); ctx.stroke();
      } else if (defectResult === 'soldering') {
        ctx.fillStyle = '#475569'; ctx.beginPath(); ctx.arc(partX-10, 230+partDroppedY, 6, 0, Math.PI*2); ctx.fill();
      }
    }
    ctx.restore();

    updateAndDrawParticles();
    drawHints();
    drawTextLabels();
    requestAnimationFrame(drawScene);
  }

  // ================= 🔥 专业中文引线标注 =================
  function drawTextLabels() {
    ctx.font = "bold 13px 'Segoe UI', sans-serif";
    ctx.lineWidth = 1.5;

    function drawLabel(text, lineStartX, lineStartY, lineEndX, lineEndY, isLeft) {
      ctx.strokeStyle = '#64748b'; ctx.fillStyle = '#334155';
      ctx.beginPath(); ctx.moveTo(lineStartX, lineStartY); ctx.lineTo(lineEndX, lineEndY); ctx.stroke();
      ctx.beginPath(); ctx.arc(lineStartX, lineStartY, 3, 0, Math.PI*2); ctx.fill();
      let textW = ctx.measureText(text).width;
      if (!isLeft) { ctx.fillText(text, lineEndX + 6, lineEndY + 4); }
      else { ctx.fillText(text, lineEndX - textW - 6, lineEndY + 4); }
    }

    // 1. 左下方：动模板
    drawLabel("动模板 (moving platen)", movingPlatenX + 30, 360, movingPlatenX - 30, 440, true);

    // 2. 右下方扇形：定模板向左下偏
    drawLabel("定模板 (fixed platen)", fixedPlatenX + 20, 360, fixedPlatenX - 30, 440, true);

    // 3. 右下方扇形：压室向右下偏
    drawLabel("压室 (chamber)", fixedPlatenX + 80, 310, fixedPlatenX + 110, 440, false);

    // 4. 左上方扇形发散排版
    let baseCX = (moldOpenDist === 0) ? rightDieX : leftDieX + 60;
    drawLabel("压铸型腔 (casting cavity)", baseCX - 10, 170, baseCX - 50, 40, true);
    drawLabel("模具 (die)", leftDieX + 20, 130, leftDieX - 50, 80, true);

    // 5. 右上方：右模具
    drawLabel("模具 (die)", rightDieX + 40, 130, rightDieX + 90, 60, false);

    // 6. 右上方偏右：给汤勺
    if (step === 2 || (step === 3 && chamberLevel > 0)) {
      drawLabel("给汤勺 (metal ladle)", fixedPlatenX + 180, 160, fixedPlatenX + 240, 90, false);
    }

    // 7. 右侧：压射冲头
    drawLabel("压射冲头 (injection piston)", fixedPlatenX + 220 - pistonPush, 295, fixedPlatenX + 280, 390, false);
  }

  function updateAndDrawParticles() {
    for(let i = particles.length - 1; i >= 0; i--) {
      let p = particles[i]; p.x += p.vx; p.y += p.vy; p.alpha -= 0.03;
      if (p.alpha <= 0) { particles.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = p.alpha;
      if (p.type === 'steam') { ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI*2); ctx.fill(); }
      else { ctx.fillStyle = '#f97316'; ctx.fillRect(p.x, p.y, p.size, p.size); }
      ctx.restore();
    }
  }

  function drawHints() {
    let offset = Math.sin(Date.now() / 180) * 8; ctx.fillStyle = '#10b981'; ctx.font = "bold 24px Arial";
    if (step === 1 && !isDragging) ctx.fillText("👉", leftDieX - 35 + offset, 240);
    else if (step === 2 && !isDragging) ctx.fillText("👆", fixedPlatenX + 200, 160 - offset);
    else if (step === 3 && !isDragging) ctx.fillText("👈", fixedPlatenX + 210 - offset, 305);
    else if (step === 4 && !isDragging) { ctx.beginPath(); ctx.arc(rightDieX, 240, 22 + Math.abs(offset), 0, Math.PI*2); ctx.fillStyle='rgba(14, 165, 233, 0.3)'; ctx.fill();
  ctx.fillStyle = '#0ea5e9'; ctx.font = "12px sans-serif"; ctx.fillText("长按冷却", rightDieX - 24, 244); }
    else if (step === 5 && !isDragging) ctx.fillText("👈", leftDieX - 35 - offset, 240);
    else if (step === 6 && !partIsDropped && !isDragging) ctx.fillText("👉", leftDieX - 55 + offset, 240);
  }

  // ================= 触屏与鼠标交互控制 =================
  function getEventPos(evt) {
    let rect = canvas.getBoundingClientRect();
    let clientX = evt.clientX || (evt.touches && evt.touches[0] ? evt.touches[0].clientX : 0);
    let clientY = evt.clientY || (evt.touches && evt.touches[0] ? evt.touches[0].clientY : 0);
    return { x: (clientX - rect.left) * (canvas.width / rect.width), y: (clientY - rect.top) * (canvas.height / rect.height) };
  }

  function startDrag(e) {
    if (partIsDropped) return;
    let pos = getEventPos(e); let hit = false;
    if(step === 1 && pos.x > movingPlatenX - 10 && pos.x < leftDieX + 30) hit = true;
    if(step === 2 && pos.y < 260 && pos.x > fixedPlatenX + 50) hit = true;
    if(step === 3 && pos.x > fixedPlatenX + 130 && pos.y > 260) hit = true;
    if(step === 4 && pos.x > leftDieX && pos.x < rightDieX + 40) hit = true;
    if(step === 5 && pos.x > movingPlatenX - 10 && pos.x < leftDieX + 30) hit = true;
    if(step === 6 && pos.x > movingPlatenX - 40 && pos.x < leftDieX) hit = true;
    if (hit) { isDragging = true; dragStartX = pos.x; dragStartY = pos.y; if(e.cancelable && e.type !== 'mousedown') e.preventDefault(); }
  }

  function moveDrag(e) {
    if (!isDragging) return;
    if(e.cancelable && e.type !== 'mousemove') e.preventDefault();
    let pos = getEventPos(e);
    let deltaX = pos.x - dragStartX;
    let deltaY = dragStartY - pos.y;

    if (step === 1) {
      progressVal = Math.max(0, Math.min(100, (deltaX / 120) * 100)); moldOpenDist = 140 - (progressVal / 100 * 140);
    }
    else if (step === 2) {
      let dragDist = Math.max(deltaX, deltaY);
      progressVal = Math.max(0, Math.min(100, (dragDist / 80) * 100));
      ladleTilt = (progressVal / 100) * 60;
      chamberLevel = progressVal;
    }
    else if (step === 3) {
      progressVal = Math.max(0, Math.min(100, (-deltaX / 120) * 100)); pistonPush = (progressVal / 100) * 195; cavityFill = progressVal; if(Math.random()>0.6)
  createParticle(rightDieX, 240, 'spark');
    }
    else if (step === 5) {
      progressVal = Math.max(0, Math.min(100, (-deltaX / 120) * 100)); moldOpenDist = (progressVal / 100 * 140); pistonPush = 195 - (progressVal / 100 * 195);
    }
    else if (step === 6) {
      progressVal = Math.max(0, Math.min(100, (deltaX / 50) * 100)); ejectDist = (progressVal / 100) * 35;
    }
  }

  let holdTimer;
  function startHold(e) {
    startDrag(e);
    if (step === 4 && isDragging) {
      holdTimer = setInterval(() => { progressVal += 25; holdCoolProgress = progressVal; partTemp = 1.0 - (progressVal / 100); createParticle(rightDieX, 230, 'steam'); if
  (progressVal >= 100) { stopDrag(); } }, 40);
    }
  }

  canvas.addEventListener('mousedown', startHold);
  canvas.addEventListener('touchstart', startHold, {passive: false});
  canvas.addEventListener('mousemove', moveDrag);
  window.addEventListener('touchmove', moveDrag, {passive: false});

  function stopDrag() {
    clearInterval(holdTimer);
    if (isDragging) { isDragging = false; checkComplete(); }
  }
  window.addEventListener('mouseup', stopDrag);
  window.addEventListener('touchend', stopDrag);

  function checkComplete() {
    if (progressVal >= 75) {
      let prevStep = step; progressVal = 0;

      if (prevStep === 1) { moldOpenDist = 0; }
      if (prevStep === 2) { chamberLevel = 100; ladleTilt = 0; }
      if (prevStep === 3) { pistonPush = 195; cavityFill = 100; triggerShake('shake-heavy'); calculateDefects(); }
      if (prevStep === 5) { moldOpenDist = 140; pistonPush = 0; }

      if (prevStep === 6) {
        partIsDropped = true;
        let dropAnim = setInterval(() => { partDroppedY += 8; if(partDroppedY > 250){ clearInterval(dropAnim); showFinalResult(); } }, 20);
      } else if (prevStep < 6) {
        advanceStep(prevStep + 1);
      }
    } else {
      progressVal = 0;
      if(step === 1) moldOpenDist = 140;
      if(step === 2) { ladleTilt = 0; chamberLevel = 0; }
      if(step === 3) { pistonPush = 0; cavityFill = 0; }
      if(step === 4) { holdCoolProgress = 0; partTemp = 1.0; }
      if(step === 5) { moldOpenDist = 0; pistonPush = 195; }
      if(step === 6) ejectDist = 0;
    }
  }

  function advanceStep(nextStep) {
    step = nextStep; btnPrev.disabled = (step === 1);
    stepNumEl.innerText = step; stepNameEl.innerText = stepInfo[step-1].name;
    actionPrompt.innerHTML = stepInfo[step-1].prompt;
  }

  function calculateDefects() {
    let meltT = parseInt(meltSlider.value); let moldT = parseInt(moldSlider.value);
    if (meltT < 600 || moldT < 150) defectResult = 'coldShut';
    else if (meltT > 750 && moldT > 280) defectResult = 'soldering';
    else defectResult = 'perfect';
  }

  function showFinalResult() {
    if (defectResult === 'coldShut') {
      feedbackBox.className = 'feedback-box error';
      feedbackBox.innerHTML = '<strong>❌ 报废：严重冷隔 (Cold Shut)</strong><br><b>CMF失效：</b>抛光时分层脱落，烤漆时起泡。';
    } else if (defectResult === 'soldering') {
      feedbackBox.className = 'feedback-box error';
      feedbackBox.innerHTML = '<strong>❌ 报废：金属粘模与热裂 (Soldering/Cracking)</strong><br><b>CMF失效：</b>表面拉伤，无法进行高光电镀或阳极氧化。';
    } else {
      feedbackBox.className = 'feedback-box success';
      feedbackBox.innerHTML = '<strong>✅ 完美成型！良品底座铸件</strong><br><b>CMF评估：</b>表面状态极佳，全面兼容镜面抛光与机能电镀。';
    }
  }

  // ✅ 修复版：返回上一步按钮 - 根据目标步骤完整重置状态
  btnPrev.onclick = () => {
    if (step > 1) {
      step--;
      progressVal = 0;
      partIsDropped = false;
      partDroppedY = 0;
      ejectDist = 0;
      ladleTilt = 0;
      chamberLevel = 0;
      pistonPush = 0;
      cavityFill = 0;
      holdCoolProgress = 0;
      partTemp = 1.0;
      defectResult = 'none';

      // 根据目标步骤设置 moldOpenDist（步骤 1 和步骤 5/6 时模具是开的，其他是合上的）
      if (step === 1 || step === 5 || step === 6) {
        moldOpenDist = 140;
      } else {
        moldOpenDist = 0;
      }

      advanceStep(step);
      feedbackBox.className = 'feedback-box neutral';
      feedbackBox.innerHTML = "[已回退] 状态已重置，请根据画面绿色箭头指示，重新操作此工序。";
    }
  };

  function resetSimulation() {
    step = 1; moldOpenDist = 140; ladleTilt = 0; chamberLevel = 0; pistonPush = 0; cavityFill = 0; holdCoolProgress = 0; partTemp = 1.0; ejectDist = 0; partDroppedY = 0;
  partIsDropped = false; defectResult = 'none'; particles = [];
    btnPrev.disabled = true; advanceStep(1);
    feedbackBox.className = 'feedback-box neutral'; feedbackBox.innerHTML = "[系统已复位] 模具与压室状态清空，温度参数已就绪。";
  }
  btnReset.onclick = resetSimulation;

  // 系统启动
  updateTempHints();
  advanceStep(1);
  drawScene();