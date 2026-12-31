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
    for (const quality of [0.6, 0.45, 0.3]) {
      const text = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (text.length <= most) return text;
    }
  }
  throw new Error('photo too large');
}

function fromFile(most: number): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', 'environment');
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
export async function takePhoto(box: HTMLElement, name: string, title = 'Get this in your photo', most: number = PHOTO.maxChars): Promise<string | null> {
  const video = box.querySelector('video')!;
  const snap = box.querySelector<HTMLButtonElement>('[data-snap]')!;
  const back = box.querySelector<HTMLButtonElement>('[data-back]')!;
  box.querySelector('[data-title]')!.textContent = title;
  box.querySelector('[data-name]')!.textContent = name;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
      audio: false,
    });
  } catch {
    return fromFile(most);
  }
  try {
    video.srcObject = stream;
    box.hidden = false;
    await video.play();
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
