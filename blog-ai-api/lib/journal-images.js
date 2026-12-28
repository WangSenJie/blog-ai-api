'use strict';

const { randomUUID } = require('node:crypto');
const maxBytes = 480 * 1024;
const maxImages = 6;
const legacy = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/journal\/[a-z0-9-]+\.jpg$/i;
const protectedImage = /^https:\/\/[a-z0-9-]+\.private\.blob\.vercel-storage\.com\/journal\/[a-z0-9-]+\.jpg$/i;

function blobStorage(env) {
  const token = env.JOURNAL_MEDIA_READ_WRITE_TOKEN;
  return {
    async upload(bytes) {
      if (!token) throw Error('No media storage');
      const { put } = require('@vercel/blob');
      const result = await put('journal/' + randomUUID() + '.jpg', bytes, {
        access: 'private', token, contentType: 'image/jpeg'
      });
      if (!protectedImage.test(result.url)) throw Error('Invalid store');
      return result.url;
    },
    async read(url) {
      const old = legacy.test(url);
      const credential = old ? env.BLOB_READ_WRITE_TOKEN : token;
      if (!credential || (!old && !protectedImage.test(url))) throw Error('Invalid media');
      const { get } = require('@vercel/blob');
      const result = await get(url, { access: old ? 'public' : 'private', token: credential });
      if (result?.statusCode !== 200 || result.blob.size > maxBytes) throw Error('Missing media');
      return Buffer.from(await new Response(result.stream).arrayBuffer());
    },
    async remove(urls) {
      const { del } = require('@vercel/blob');
      for (const [pattern, credential] of [[protectedImage, token], [legacy, env.BLOB_READ_WRITE_TOKEN]]) {
        const group = urls.filter(url => pattern.test(url));
        if (!group.length) continue;
        if (!credential) throw Error('No media storage');
        await del(group, { token: credential });
      }
    }
  };
}

// Retained URLs may only refer to the previous revision of this entry.
// Never fetch arbitrary user URLs or accept HTML, SVG or other active content.
function prepareImages(text, images, previous = []) {
  if (!Array.isArray(images) || images.length > maxImages) return null;
  const result = [];
  for (const image of images) {
    const slot = image?.slot;
    if (!Number.isInteger(slot) || slot < 1 || slot > maxImages ||
        result.some(row => row.slot === slot) || !text.includes('【图片' + slot + '】')) return null;
    if (image.url) {
      const prior = previous.find(row => row.url === image.url && row.slot === slot);
      if (!prior || image.data) return null;
      result.push(prior);
      continue;
    }
    const { data, width, height } = image;
    if (![width, height].every(n => Number.isInteger(n) && n >= 1 && n <= 1920) ||
        typeof data !== 'string' || data.length > maxBytes * 4 / 3 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length < 20 || bytes.length > maxBytes || bytes.readUIntBE(0, 3) !== 0xffd8ff ||
        bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return null;
    result.push({ slot, width, height, bytes });
  }
  return result;
}

async function removeImages(storage, urls) {
  if (!urls.length) return;
  try {
    await storage.remove(urls);
  } catch {
    console.error('journal.media cleanup_failed');
  }
}

// Even public photos use the private store. A revision-specific API URL
// allows access to be revoked on edit, without copying the photo again.
function clientItem(item) {
  if (!item.images) return item;
  const images = item.images.map(row => legacy.test(row.url) ? row : {
    ...row, url: '?image=' + item.id + '&slot=' + row.slot + '&version=' + item.version
  });
  return { ...item, images };
}

async function saveImages(storage, prepared, previous) {
  const uploaded = [];
  const rows = await Promise.allSettled(prepared.map(async ({ bytes, ...row }) => {
    if (!bytes) {
      // prepareImages has verified this reference against the client view.
      const prior = previous.images.find(image => image.slot === row.slot);
      if (protectedImage.test(prior.url)) return prior;
      if (!legacy.test(prior.url)) throw Error('Unknown image');
      bytes = await storage.read(prior.url);
    }
    const url = await storage.upload(bytes);
    uploaded.push(url);
    if (!protectedImage.test(url)) throw Error('Invalid image');
    return { ...row, url };
  }));
  if (rows.some(row => row.status === 'rejected')) {
    await removeImages(storage, uploaded);
    return null;
  }
  return { images: rows.map(row => row.value), uploaded };
}

module.exports = { blobStorage, clientItem, prepareImages, saveImages, removeImages };
