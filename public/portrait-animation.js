const width = 576;
const height = 1024;
const mouth = { x: 208, y: 349, width: 159, height: 102 };
const eyes = [
  { x: 218, y: 278, width: 67, height: 61 },
  { x: 294, y: 276, width: 68, height: 61 },
];

// The middle rows meet at the upper and lower edges of the mouth opening.
const poses = [
  { x: [0, 37, 74, 111, 159], y: [0, 19, 30, 34, 51, 102] },
  { file: 'mouth-open.png', x: [0, 37, 78, 117, 159], y: [0, 20, 31, 47, 66, 102] },
  { file: 'mouth-narrow.png', x: [0, 39, 78, 115, 159], y: [0, 19, 30, 40, 56, 102] },
  { file: 'mouth-round.png', x: [0, 62, 81, 103, 159], y: [0, 21, 35, 47, 64, 102] },
];
const blinkMarks = [1.28, 4.13, 7.46, 8.02, 11.67, 15.88, 18.51, 22.79, 26.35];

async function loadPortraitImage(file, expectedWidth, expectedHeight) {
  const img = new Image();
  img.src = new URL('./assets/ded-moroz-' + file, import.meta.url).href;
  await img.decode();
  if (img.naturalWidth !== expectedWidth || img.naturalHeight !== expectedHeight) {
    throw new Error('Неверные размеры кадра Деда Мороза.');
  }
  return img;
}

function layer(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

function feather(ctx, w, h, start = 0.62) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.translate(w / 2, h / 2);
  ctx.scale(w / 2, h / 2);
  const mask = ctx.createRadialGradient(0, 0, start, 0, 0, 1);
  mask.addColorStop(0, '#000');
  mask.addColorStop(1, '#0000');
  ctx.fillStyle = mask;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function blendCoordinates(axis, weights) {
  return poses[0][axis].map((_, index) => {
    return poses.reduce((sum, pose, poseIndex) => sum + pose[axis][index] * weights[poseIndex], 0);
  });
}

function paintWarp(ctx, img, pose, toX, toY) {
  for (let v = 0; v < toY.length - 1; v++) {
    for (let u = 0; u < toX.length - 1; u++) {
      const dx = Math.round(toX[u]);
      const dy = Math.round(toY[v]);
      ctx.drawImage(img,
        pose.x[u], pose.y[v],
        pose.x[u + 1] - pose.x[u], pose.y[v + 1] - pose.y[v],
        dx, dy, Math.round(toX[u + 1]) - dx, Math.round(toY[v + 1]) - dy);
    }
  }
}

function trackWeights(t, voice) {
  const { cue, step } = voice;
  const speechTime = t + 0.022;
  if (speechTime < 0 || speechTime > cue.length / 3 * step) return [1, 0, 0, 0];
  const weights = [0, 0, 0];
  const kernel = [0.07, 0.16, 0.4, 0.24, 0.13];
  const at = speechTime / step;
  const center = Math.floor(at);
  const fraction = at - center;
  for (const [index, strength] of kernel.entries()) {
    const start = (center + index - 2) * 3;
    for (let i = 0; i < weights.length; i++) {
      const from = cue[start + i] || 0;
      const into = cue[start + 3 + i] || 0;
      weights[i] += (from + (into - from) * fraction) * strength;
    }
  }
  return [1 - weights.reduce((sum, value) => sum + value, 0), ...weights];
}

export async function preparePortrait() {
  let portrait, mouthImages, blinkImages;
  try {
    [portrait, mouthImages, blinkImages] = await Promise.all([
      loadPortraitImage('portrait.jpg', width, height),
      Promise.all(poses.slice(1).map(({ file }) => loadPortraitImage(file, mouth.width, mouth.height))),
      Promise.all(eyes.map((eye, index) => loadPortraitImage('blink-' + index + '.png', eye.width, eye.height))),
    ]);
  } catch {
    throw new Error('Портрет Деда Мороза не загрузился. Попробуйте ещё раз.');
  }
  const neutral = layer(mouth.width, mouth.height);
  neutral.ctx.drawImage(portrait, mouth.x, mouth.y, mouth.width, mouth.height, 0, 0, mouth.width, mouth.height);
  const images = [neutral.canvas, ...mouthImages];
  const patch = layer(mouth.width, mouth.height);
  const blinkLayers = eyes.map((area, index) => {
    const image = layer(area.width, area.height);
    image.ctx.drawImage(blinkImages[index], 0, 0);
    feather(image.ctx, area.width, area.height, 0.54);
    return { ...area, canvas: image.canvas };
  });

  return (ctx, t, voice) => {
    const weights = trackWeights(t, voice);
    ctx.save();
    ctx.translate(width * 0.5 + 1.15 * Math.sin(t * 0.89), height * 0.37 + 1.1 * Math.sin(t * 1.53) + weights[1]);
    ctx.rotate(0.0032 * Math.sin(t * 0.68));
    const zoom = 1.016 + 0.004 * (1 - Math.cos(t * 0.39));
    ctx.scale(zoom, zoom);
    ctx.translate(-width * 0.5, -height * 0.37);
    ctx.drawImage(portrait, 0, 0, width, height);

    if (weights[0] < 0.994) {
      const x = blendCoordinates('x', weights);
      const y = blendCoordinates('y', weights);
      patch.ctx.clearRect(0, 0, mouth.width, mouth.height);
      let total = 0;
      for (const [index, weight] of weights.entries()) {
        if (weight < 0.006) continue;
        total += weight;
        patch.ctx.globalAlpha = weight / total;
        paintWarp(patch.ctx, images[index], poses[index], x, y);
      }
      patch.ctx.globalAlpha = 1;
      feather(patch.ctx, mouth.width, mouth.height, 0.68);
      ctx.drawImage(patch.canvas, mouth.x, mouth.y);
    }

    const blinkTime = t % 29;
    const blink = blinkMarks.find((mark) => blinkTime >= mark - 0.07 && blinkTime <= mark + 0.13);
    if (blink !== undefined) {
      const delta = blinkTime - blink;
      ctx.globalAlpha = Math.cos(delta / (delta < 0 ? 0.07 : 0.13) * Math.PI / 2) ** 1.25;
      for (const eye of blinkLayers) ctx.drawImage(eye.canvas, eye.x, eye.y);
    }
    ctx.restore();
  };
}
