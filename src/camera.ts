/**
 * Takes a photo inside the page. The phone's own camera app would hide the
 * page and make the runner look offline, so it is only the fallback.
 */
import { PHOTO } from './settings';

/** Shrinks a picture until it is small enough for relays to carry. */
function shrink(source: CanvasImageSource, width: number, height: number, most: number): string {
  for (const size of PHOTO.sizes) {
    const scale = Math.min(1, size / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
    // Bigger and a little rougher looks better than small and smooth, up to a point.
    for (const quality of size > 500 ? [0.6, 0.5, 0.4] : [0.6, 0.45, 0.3]) {
      const text = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (text.length <= most) return text;
    }
  }
  throw new Error('photo too large');
}

function fromFile(most: number, front: boolean): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', front ? 'user' : 'environment');
    input.oncancel = () => resolve(null);
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        const picture = await createImageBitmap(file);
        resolve(shrink(picture, picture.width, picture.height, most));
      } catch (e) {
        reject(e);
      }
    };
    input.click();
  });
}

/** Resolves to a base64 JPEG of at most `most` letters, or null if the player changed their mind. */
export async function takePhoto(box: HTMLElement, name: string, title = 'Get this in your photo', most: number = PHOTO.maxChars, front = false): Promise<string | null> {
  const video = box.querySelector('video')!;
  const snap = box.querySelector<HTMLButtonElement>('[data-snap]')!;
  const back = box.querySelector<HTMLButtonElement>('[data-back]')!;
  box.querySelector('[data-title]')!.textContent = title;
  box.querySelector('[data-name]')!.textContent = name;
  const turn = box.querySelector<HTMLButtonElement>('[data-turn]')!;
  let stream: MediaStream, selfie = front;
  const open = () => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: selfie ? 'user' : 'environment' }, width: { ideal: 1280 } }, audio: false });
  try {
    stream = await open();
  } catch {
    return fromFile(most, front);
  }
  const show = async () => { video.srcObject = stream; video.classList.toggle('selfie', selfie); await video.play(); };
  try {
    box.hidden = false;
    await show();
    turn.onclick = async () => {
      // Phones only open one camera at a time.
      stream.getTracks().forEach((t) => t.stop());
      selfie = !selfie;
      try { stream = await open(); await show(); } catch { selfie = !selfie; stream = await open(); await show(); }
    };
    const agreed = await new Promise<boolean>((resolve) => {
      snap.onclick = () => resolve(true);
      back.onclick = () => resolve(false);
    });
    return agreed && video.videoWidth ? shrink(video, video.videoWidth, video.videoHeight, most) : null;
  } finally {
    box.hidden = true;
    video.srcObject = null;
    stream.getTracks().forEach((t) => t.stop());
  }
}

/** Practice mode has nothing to photograph, so it draws a flag. */
export function pretendPhoto(label: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 240;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#9cc4e4';
  c.fillRect(0, 0, 320, 240);
  c.fillStyle = '#14213d';
  c.fillRect(90, 40, 8, 170);
  c.fillStyle = '#c2410c';
  c.fillRect(98, 44, 130, 80);
  c.fillStyle = '#14213d';
  c.font = '600 20px sans-serif';
  c.fillText(label, 98, 190);
  return canvas.toDataURL('image/jpeg', 0.6).split(',')[1];
}

/** And for a selfie, whoever was there, in front of some buildings. */
export function pretendSelfie(people: number, dice: () => number = Math.random): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 }), c = canvas.getContext('2d')!, pick = (list: string[]) => list[Math.floor(dice() * list.length)];
  c.fillStyle = pick(['#9cc4e4', '#f2b279', '#2b3a67', '#c9d6df']); c.fillRect(0, 0, 640, 480);
  for (let x = -20; x < 640;) { const w = 60 + dice() * 90, h = 140 + dice() * 200; c.fillStyle = pick(['#a8654a', '#cdb892', '#7d8799', '#b9a27e']); c.fillRect(x, 400 - h, w, h + 80); c.fillStyle = '#10162b55'; for (let wx = x + 10; wx < x + w - 14; wx += 24) for (let wy = 412 - h; wy < 390; wy += 32) c.fillRect(wx, wy, 13, 18); x += w + 2; }
  c.lineCap = 'round';
  for (let i = 0; i < people; i++) {
    const x = people > 1 ? 210 + i * 220 : 320, tilt = (dice() - 0.5) * 30, draw = (ink: string, more: number) => { c.strokeStyle = c.fillStyle = ink; c.lineWidth = 120 + more; c.beginPath(); c.moveTo(x, 380); c.lineTo(x, 520); c.stroke(); c.lineWidth = 42 + more; c.beginPath(); c.moveTo(x - 50, 370); c.lineTo(x - 110, i ? 440 : 250 + tilt); c.moveTo(x + 50, 370); c.lineTo(x + 105, i ? 250 - tilt : 440); c.stroke(); c.beginPath(); c.arc(x + tilt, 225, 74 + more / 2, 0, 7); c.fill(); };
    draw('#fff', 16); draw('#e2480a', 0);
  }
  for (const quality of [0.7, 0.55, 0.4, 0.25]) { const jpeg = canvas.toDataURL('image/jpeg', quality).split(',')[1]; if (jpeg.length <= PHOTO.maxChars) return jpeg; }
  return '';
}
