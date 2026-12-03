// Keep the scene visible beside desktop controls and above mobile controls.
export function getSceneInsets(canvas, panel, header) {
  const beside = panel.left > canvas.left + canvas.width / 2
    && panel.top < canvas.bottom && panel.bottom > canvas.top;
  const right = beside ? canvas.right - panel.left + 12 : 16;
  return {
    l: 16,
    r: Math.min(right, Math.max(16, canvas.width - 256)),
    t: header.bottom > canvas.top ? header.bottom - canvas.top + 20 : 16,
    b: canvas.height <= 440 ? 24 : 72,
  };
}
