// What may be attached to a chat message. Files are read, sent once and dropped: they are never stored.
export const ACCEPT = '.png,.jpg,.jpeg,.webp,.txt,.md';
const MAX = { image: 40, text: 3 }; // a tour needs many photos; only a few are shown to the model
const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_TEXT = 200_000;
export const READ_CHARS = 4000;
const MAX_SIDE = 1024;

export const kindOf = (f) => {
  if (/^image\/(png|jpeg|webp)$/.test(f.type)) return 'image';
  // browsers often give .md no type at all
  return /\.(txt|md)$/i.test(f.name) ? 'text' : null;
};

export function checkFiles(have, added) {
  const files = [...have];
  const problems = [];
  for (const f of added) {
    const kind = kindOf(f);
    if (!kind) problems.push(`${f.name} can't be attached. Use PNG, JPG, WebP, TXT or MD.`);
    else if (files.filter((x) => kindOf(x) === kind).length >= MAX[kind])
      problems.push(`${f.name} was not added: at most ${MAX[kind]} ${kind === 'image' ? 'images' : 'text files'} a message.`);
    else if (f.size > (kind === 'image' ? MAX_IMAGE : MAX_TEXT))
      problems.push(`${f.name} is too big. ${kind === 'image' ? 'Images can be up to 8 MB.' : 'Text files can be up to 200 KB.'}`);
    else {
      files.push(f);
      if (kind === 'text' && f.size > READ_CHARS) problems.push(`Only the first ${READ_CHARS} characters of ${f.name} are read.`);
    }
  }
  return { files, problems };
}

/** What the model gets: `look` is read and sent, `named` is only listed by file name. Floor plan first. */
export const forModel = (files, message = '') => {
  const pictures = files.filter((f) => kindOf(f) === 'image').sort((a, b) => /plan/i.test(b.name) - /plan/i.test(a.name));
  const seen = /\b(style|colou?rs?|mood|vibe|like this|reference|inspir\w*)\b/i.test(message) ? pictures.slice(0, 2) : [];
  return { look: [...seen, ...files.filter((f) => kindOf(f) === 'text')], named: pictures.filter((f) => !seen.includes(f)) };
};

/** Browser only. Images are scaled to 1024px JPEG, which also drops the camera's GPS data. */
export const readFiles = (files) =>
  Promise.all(files.map(async (file) => {
    if (kindOf(file) === 'text') return { name: file.name, kind: 'text', data: (await file.text()).slice(0, READ_CHARS) };
    const bmp = await createImageBitmap(file).catch(() => {
      throw new Error(`${file.name} couldn't be opened. Try another picture.`);
    });
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * k));
    canvas.height = Math.max(1, Math.round(bmp.height * k));
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff'; // JPEG has no see-through
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return { name: file.name, kind: 'image', data: canvas.toDataURL('image/jpeg', 0.85) };
  }));
