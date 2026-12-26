'use strict';

const { randomUUID } = require('node:crypto');
const maxBytes = 480 * 1024;
const maxImages = 6;

function blobStorage(env) {
  const token = env.BLOB_READ_WRITE_TOKEN;
  return {
    async upload(bytes) {
      if (!token) throw Error('No media storage');
      const { put } = require('@vercel/blob');
      const result = await put('journal/' + randomUUID() + '.jpg', bytes, {
        access: 'public', token, contentType: 'image/jpeg', cacheControlMaxAge: 3600
      });
      return result.url;
    },
    async remove(urls) {
      if (!urls.length) return;
      if (!token) throw Error('No media storage');
      const { del } = require('@vercel/blob');
      await del(urls, { token });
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

async function saveImages(storage, prepared) {
  const uploaded = [];
  const rows = await Promise.allSettled(prepared.map(async ({ bytes, ...row }) => {
    if (!bytes) return row;
    const url = await storage.upload(bytes);
    uploaded.push(url);
    return { ...row, url };
  }));
  if (rows.some(row => row.status === 'rejected')) {
    await removeImages(storage, uploaded);
    return null;
  }
  return { images: rows.map(row => row.value), uploaded };
}

module.exports = { blobStorage, prepareImages, saveImages, removeImages };
