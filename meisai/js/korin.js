// 公式キャラ「こりん」。首に鈴をつけた二頭身のねこ。
// 表情: normal / happy / worry、ポーズ: stand(立つ) / sit(座る) / side(横向きで歩く) / back(後ろ姿) / sleep(寝る)
//        / peek(後ろ向きに座ってふり返る) / loaf(香箱座り) / wave(手をふる) / coin(コインを数える)
(function () {
  const INK = '#43343a', BODY = '#fbeeda', PATCH = '#eeb985';
  const oval = (cx, cy, rx, ry, fill) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"></ellipse>`;
  const shape = (d, fill) => `<path d="${d}" fill="${fill}"></path>`;
  const line = (d, width = 4, color = INK) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"></path>`;

  const EYES = {
    open: [73, 127].map((x) => oval(x, 84, 7.5, 9.5, INK) + oval(x + 2.5, 80.5, 2.8, 3.2, '#fff')).join(''),
    smile: line('M64 87q9 -12 18 0') + line('M118 87q9 -12 18 0'),
  };
  const FACE = {
    normal: EYES.open + line('M91 102q4.5 7 9 0q4.5 7 9 0', 3.5),
    happy: EYES.smile + shape('M90 102h20c0 9 -4 14 -10 14s-10 -5 -10 -14z', '#d9727c'),
    worry: EYES.open + line('M64 69l14 -5', 3.5) + line('M136 69l-14 -5', 3.5) + line('M93 109q7 -6 14 0', 3.5)
      + shape('M158 52c7 9 9 13 9 17a8 8 0 0 1 -16 0c0 -4 2 -8 7 -17z', '#9fcdf0'),
  };
  const ARMS = {
    normal: line('M68 152L56 176', 18, BODY) + line('M132 152L144 176', 18, BODY),
    happy: line('M66 152L42 128', 19, BODY) + line('M134 152L158 128', 19, BODY),
    worry: line('M68 152L62 130', 18, BODY) + line('M132 154L144 176', 18, BODY),
  };
  const HEAD = shape('M36 66L40 12Q64 22 84 36z', PATCH) + shape('M164 66L160 12Q136 22 116 36z', BODY)
    + shape('M45 45L48 26Q60 32 68 39z', '#f4a9a8') + shape('M155 45L152 26Q140 32 132 39z', '#f4a9a8')
    + oval(100, 80, 68, 56, BODY) + shape('M34 66C40 40 62 25 92 24C92 48 70 68 34 74z', PATCH)
    + oval(56, 101, 10, 6.5, '#f6b3a9') + oval(144, 101, 10, 6.5, '#f6b3a9') + shape('M95 94h10l-5 6z', '#e08a86')
    + line('M30 92l-16 -3M30 102l-15 4M170 92l16 -3M170 102l15 4', 3, '#d9c3a3');
  const TORSO = line('M136 200q34 2 30 -30q-2 -12 8 -14', 13, PATCH) + oval(82, 222, 16, 10, BODY) + oval(118, 222, 16, 10, BODY)
    + shape('M62 160c0-24 14-34 38-34s38 10 38 34v26c0 24-14 36-38 36s-38-12-38-36z', BODY);
  const COLLAR = shape('M66 133q34 16 68 0l-2 11q-32 14 -64 0z', '#e0787c');
  const BELL = `<g class="bell">${oval(100, 162, 15, 15, '#f0cd75')}${oval(95, 156, 4.5, 3.5, '#fdf0bd')}${line('M87 163h26', 3, '#a87b25')}${oval(100, 169, 3.2, 3.2, '#7a5718')}${line('M100 171v5', 3, '#7a5718')}</g>`;

  const SHADE = '#ecdcc2';
  const move = (dx, dy, inner) => `<g transform="translate(${dx} ${dy})">${inner}</g>`;

  // ちょこんと座る。足の裏が見える
  const seat = line('M138 208q36 0 30 -30q-2 -11 8 -13', 13, PATCH)
    + shape('M56 204c0-34 16-60 44-60s44 26 44 60c0 14-18 21-44 21s-44-7-44-21z', BODY)
    + [66, 134].map((x) => oval(x, 215, 19, 14, BODY) + oval(x, 218, 8, 6, '#f4b9b0') + oval(x - 8, 208, 3, 3, '#f4b9b0') + oval(x, 206, 3, 3, '#f4b9b0') + oval(x + 8, 208, 3, 3, '#f4b9b0')).join('')
    ;
  const sit = (mood) => seat + move(0, 14, HEAD + FACE[mood] + COLLAR)
    + (mood === 'happy' ? line('M68 164L46 144', 18, BODY) + line('M132 164L154 144', 18, BODY) : line('M74 168L88 196', 17, SHADE) + line('M126 168L112 196', 17, SHADE))
    + move(0, 12, BELL);

  // ななめ右を向いて歩く
  const side = () => line('M72 198q-38 2 -36 -28q0 -12 -11 -14', 13, PATCH)
    + line('M112 154L134 172', 17, SHADE) + oval(78, 221, 17, 10, SHADE)
    + shape('M66 162c0-24 12-34 34-34s36 10 36 34v24c0 24-13 36-35 36s-35-12-35-36z', BODY)
    + `<g transform="rotate(-14 126 216)">${oval(126, 216, 18, 10, BODY)}</g>`
    + shape('M102 34L128 4Q142 22 144 50z', BODY) + shape('M114 32L128 16Q136 28 137 42z', '#f4a9a8')
    + shape('M42 62L42 12Q70 16 92 34z', PATCH)
    + oval(100, 80, 67, 56, BODY)
    + shape('M33 74C34 44 58 24 88 25C90 52 66 74 33 74z', PATCH)
    + oval(101, 84, 7.5, 9.5, INK) + oval(104, 80.5, 2.8, 3.2, '#fff') + oval(148, 84, 6.2, 9.5, INK) + oval(150, 80.5, 2.4, 3.2, '#fff')
    + oval(84, 102, 10, 6.5, '#f6b3a9') + oval(157, 101, 6, 6, '#f6b3a9')
    + shape('M123 94h10l-4.500 6z', '#e08a86') + line('M120 102q4 7 8.500 0q4 7 8 0', 3.5) + line('M62 96l-17 -1M63 106l-16 5M166 94l13 -4M166 103l13 2', 3, '#d9c3a3')
    + shape('M68 133q36 16 68 -2l0 11q-34 18 -67 2z', '#e0787c')
    + line('M92 156L78 180', 18, BODY) + move(22, 0, BELL);

  // 座った後ろ姿。模様は正面と左右が逆になる
  const rear = oval(62, 217, 16, 9, SHADE) + oval(138, 217, 16, 9, SHADE)
    + shape('M56 204c0-34 16-60 44-60s44 26 44 60c0 14-18 21-44 21s-44-7-44-21z', BODY)
    + shape('M64 172C74 158 98 160 100 176C100 194 76 202 60 194C58 186 60 178 64 172z', PATCH);
  const rearTail = line('M100 208q50 14 50 -20q0 -15 13 -18', 14, PATCH);
  const back = () => rear
    + shape('M36 80L40 26Q64 36 84 50z', BODY) + shape('M164 80L160 26Q136 36 116 50z', PATCH)
    + oval(100, 94, 68, 56, BODY) + shape('M166 80C160 54 138 39 108 38C108 62 130 82 166 88z', PATCH)
    + line('M31 104l-15 3M169 104l15 3', 3, '#d9c3a3') + shape('M66 146q34 14 68 0l-2 10q-32 13 -64 0z', '#e0787c')
    + rearTail;

  // 向こうを向いて座ったまま、ふり返ってこちらを見る
  const peek = (mood) => rear + rearTail + shape('M64 144q36 16 72 -2l-2 11q-34 15 -68 1z', '#e0787c')
    + `<g transform="translate(48 26) scale(.8)">${BELL}</g>`
    + `<g transform="rotate(8 100 100) translate(4 12)">${HEAD}${FACE[mood]}</g>`;

  // 手足をしまった香箱座り
  const loaf = (mood) => line('M150 216q34 2 32 -26', 14, PATCH)
    + shape('M32 206C30 164 58 144 100 144s70 20 68 62c0 14-20 20-68 20s-68-6-68-20z', BODY) + shape('M138 154C160 164 169 184 168 206C150 202 134 180 138 154z', PATCH)
    + oval(80, 218, 18, 8, SHADE) + oval(120, 218, 18, 8, SHADE) + move(0, 22, HEAD + FACE[mood] + COLLAR) + move(0, 18, BELL);

  // 片手をふる
  const wave = (mood) => TORSO + HEAD + FACE[mood] + COLLAR + line('M68 152L56 176', 18, BODY) + line('M134 152L164 126', 19, BODY)
    + oval(165, 126, 5, 4, '#f4b9b0') + line('M181 108q8 8 8 18M184 146q5 -4 6 -9', 3.5, '#f0c290') + BELL;

  // 座ってコインを数える
  const yen = (x, y) => oval(x, y, 14, 14, '#f0cd75') + oval(x, y, 10.5, 10.5, '#f8e09a') + line(`M${x - 4.5} ${y - 6}l4.5 6l4.5 -6M${x} ${y}v7M${x - 4.5} ${y + 2}h9`, 2.2, '#a87b25');
  const coin = (mood) => seat + move(0, 14, HEAD + FACE[mood] + COLLAR) + line('M126 168L112 196', 17, SHADE) + line('M70 166L42 158', 18, BODY) + yen(32, 150) + move(0, 12, BELL)
    + [222, 214, 206].map((y) => oval(26, y, 18, 7, '#c99a3c') + oval(26, y - 3, 18, 7, '#f0cd75')).join('');

  // 丸くなって寝る(横長)
  const sleep = () => shape('M96 140C60 60 214 40 224 112C228 136 204 146 160 146z', BODY) + shape('M150 63C176 58 208 74 219 98C196 104 158 96 150 63z', PATCH)
    + line('M218 118q10 24 -22 24h-58', 14, PATCH)
    + shape('M16 72L18 22Q42 30 60 44z', PATCH) + shape('M134 72L132 22Q108 30 92 44z', BODY) + shape('M126 53L124 36Q113 41 106 47z', '#f4a9a8') + shape('M24 53L26 36Q37 41 44 47z', '#f4a9a8')
    + oval(75, 90, 64, 52, BODY) + shape('M13 78C18 54 38 39 66 38C66 62 46 80 13 86z', PATCH)
    + line('M42 93q9 9 18 0M90 93q9 9 18 0', 4) + oval(35, 109, 9, 6, '#f6b3a9') + oval(115, 109, 9, 6, '#f6b3a9')
    + shape('M70 102h10l-5 6z', '#e08a86') + line('M67 110q4 6 8 0q4 6 8 0', 3.5)
    + oval(52, 140, 17, 9, SHADE) + oval(94, 140, 17, 9, SHADE) + `<g transform="translate(50 -4) scale(.8)">${BELL}</g>`
    + line('M152 30h13l-13 15h13M178 8h17l-17 19h17', 4, '#f0c290');

  const POSES = {
    stand: (mood) => TORSO + HEAD + FACE[mood] + COLLAR + ARMS[mood] + BELL,
    sit, side, back, sleep, peek, loaf, wave, coin,
  };

  // 中身は固定の図形だけ。利用者の入力は入れない
  function korin(mood, size, pose = 'stand') {
    const box = document.createElement('span');
    box.className = `korin ${mood} ${pose}`;
    box.setAttribute('aria-hidden', 'true');
    box.style.width = size + 'px';
    box.innerHTML = `<svg viewBox="0 0 ${pose === 'sleep' ? '236 154' : '200 234'}">${POSES[pose](mood)}</svg>`;
    return box;
  }

  // 鈴の音。この端末での設定だけを覚える(最初はオフ)
  const KEY = 'korin.sound';
  let ctx = null;
  const soundOn = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
  const setSound = (on) => { try { localStorage.setItem(KEY, on ? '1' : '0'); return true; } catch { return false; } };
  function chime() {
    try {
      ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume();
      const t0 = ctx.currentTime + 0.02;
      for (const [delay, level] of [[0, 1], [0.16, 0.7]]) {
        for (const [freq, gain, len] of [[2350, 0.09, 0.9], [3530, 0.045, 0.6], [5900, 0.02, 0.35]]) {
          const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + delay;
          o.frequency.value = freq;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(gain * level, t + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0001, t + len);
          o.connect(g).connect(ctx.destination);
          o.start(t); o.stop(t + len + 0.05);
        }
      }
    } catch { /* 音が出せない環境では動きだけにする */ }
  }

  window.KKorin = { korin, soundOn, setSound, chime };
})();
