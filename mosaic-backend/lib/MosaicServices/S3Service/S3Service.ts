import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import env from '../../environment';
const fs = require('fs');

// S3 key -> the size and modified time of the file last uploaded there; shared
// by every S3Service, since the export route and the archive sweep each have one
const archivedVersions = new Map<string, string>();

export default class S3Service {
  private client: S3Client;
  private bucket: string;

  constructor() {
    this.bucket = env.getS3BucketName();
    // credentials are resolved automatically from the EC2 instance's IAM role
    this.client = new S3Client({ region: env.getAwsRegion() });
  }

  private assetKey(assetID: string, filename: string): string {
    return `assets/${assetID}/${filename}`;
  }

  // Uploads the files that aren't already in S3 as they are now. Every export
  // archives its asset, and the hourly sweep archives it again before deleting
  // the local copy, so without this the original video went up again each time.
  // The record is kept for this process only: after a restart, files go up once more.
  public async uploadAsset(assetID: string, localDir: string, filenames: string[]): Promise<void> {
    for (const filename of filenames) {
      const localPath = `${localDir}/${filename}`;
      let stats;
      try {
        stats = fs.statSync(localPath);
      } catch {
        continue;
      }
      const key = this.assetKey(assetID, filename);
      const version = `${stats.size}:${stats.mtimeMs}`;
      if (archivedVersions.get(key) === version) continue;
      // streamed, so a large original isn't read into memory first
      await this.client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: fs.createReadStream(localPath),
        ContentLength: stats.size
      }));
      archivedVersions.set(key, version);
    }
  }

  // called once an asset's local copy is deleted, so the record doesn't grow forever
  public forgetAsset(assetID: string): void {
    const prefix = this.assetKey(assetID, '');
    for (const key of archivedVersions.keys()) {
      if (key.startsWith(prefix)) archivedVersions.delete(key);
    }
  }

  public async listAssetIDs(): Promise<string[]> {
    const assetIDs = new Set<string>();
    let continuationToken: string | undefined = undefined;
    do {
      const response = await this.client.send(new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: 'assets/',
        Delimiter: '/',
        ContinuationToken: continuationToken
      }));
      (response.CommonPrefixes ?? []).forEach((p) => {
        const match = p.Prefix?.match(/^assets\/([^/]+)\/$/);
        if (match) assetIDs.add(match[1]);
      });
      continuationToken = response.NextContinuationToken;
    } while (continuationToken);
    return Array.from(assetIDs);
  }

  public async getManifest(assetID: string): Promise<any | null> {
    try {
      const response = await this.client.send(new GetObjectCommand({
        Bucket: this.bucket,
        Key: this.assetKey(assetID, 'manifest.json')
      }));
      const body = await response.Body?.transformToString();
      return body ? JSON.parse(body) : null;
    } catch (err) {
      return null;
    }
  }

  public async getSignedVideoUrl(assetID: string, filename: string, expiresInSeconds = 3600): Promise<string | null> {
    try {
      const command = new GetObjectCommand({ Bucket: this.bucket, Key: this.assetKey(assetID, filename) });
      return await getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
    } catch (err) {
      console.log(`S3Service.getSignedVideoUrl err: ${err}`);
      return null;
    }
  }
}
