import crypto from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';

const BUCKET_NAME = 'capture_uploads';
let bucket = null;

const getBucket = () => {
  if (!mongoose.connection.db) throw new Error('MongoDB is not connected');
  bucket ||= new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: BUCKET_NAME
  });
  return bucket;
};

const objectId = (id) => {
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error('Invalid capture storage id');
  return new mongoose.Types.ObjectId(id);
};

export const STORAGE_KIND = 'gridfs';

export const captureKey = (filename = 'capture.pcap') =>
  `${crypto.randomUUID()}-${String(filename).replace(/[^\w.-]/g, '_')}`;

/**
 * Persist the capture bytes in GridFS. The original temp upload can then be
 * deleted; any API instance can download the object for analysis.
 */
export async function putCapture(filePath, filename, metadata = {}) {
  const upload = getBucket().openUploadStream(captureKey(filename), {
    metadata: {
      ...metadata,
      originalName: filename,
      storedAt: new Date().toISOString()
    }
  });

  try {
    await pipeline(createReadStream(filePath), upload);
  } catch (error) {
    await getBucket()
      .delete(upload.id)
      .catch(() => undefined);
    throw error;
  }

  return upload.id;
}

export async function downloadCapture(id, destinationPath) {
  const stream = getBucket().openDownloadStream(objectId(id));
  await pipeline(stream, createWriteStream(destinationPath));
  return destinationPath;
}

export async function hasCapture(id) {
  const files = await getBucket()
    .find({ _id: objectId(id) })
    .limit(1)
    .toArray();
  return files.length > 0;
}

export async function deleteCapture(id) {
  if (!id) return;
  await getBucket()
    .delete(objectId(id))
    .catch((error) => {
      if (error?.code !== 'ENOENT') throw error;
    });
}
