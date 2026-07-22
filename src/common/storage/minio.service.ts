import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'minio';

@Injectable()
export class MinioService implements OnModuleInit {
  private readonly logger = new Logger(MinioService.name);
  public readonly client: Client;
  public readonly bucket: string;
  private readonly publicUrl: string;

  constructor(private readonly config: ConfigService) {
    this.client = new Client({
      endPoint: this.config.get<string>('minio.endPoint') as string,
      port: this.config.get<number>('minio.port'),
      useSSL: this.config.get<boolean>('minio.useSSL') as boolean,
      accessKey: this.config.get<string>('minio.accessKey') as string,
      secretKey: this.config.get<string>('minio.secretKey') as string,
    });
    this.bucket = this.config.get<string>('minio.bucket') as string;
    this.publicUrl = this.config.get<string>('minio.publicUrl') as string;
  }

  async onModuleInit() {
    try {
      await this.ensureBucket();
    } catch (err) {
      this.logger.warn(`Could not initialise MinIO bucket: ${(err as Error).message}`);
    }
  }

  async ensureBucket(): Promise<void> {
    const exists = await this.client.bucketExists(this.bucket).catch(() => false);
    if (!exists) {
      await this.client.makeBucket(this.bucket, 'us-east-1');
      // Public read policy so delivery consumers can fetch media directly.
      const policy = {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { AWS: ['*'] },
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${this.bucket}/*`],
          },
        ],
      };
      await this.client.setBucketPolicy(this.bucket, JSON.stringify(policy));
      this.logger.log(`Created MinIO bucket "${this.bucket}"`);
    }
  }

  async putObject(objectName: string, buffer: Buffer, mimeType: string): Promise<string> {
    await this.client.putObject(this.bucket, objectName, buffer, buffer.length, {
      'Content-Type': mimeType,
    });
    return this.publicUrlFor(objectName);
  }

  async removeObject(objectName: string): Promise<void> {
    await this.client.removeObject(this.bucket, objectName);
  }

  publicUrlFor(objectName: string): string {
    return `${this.publicUrl}/${this.bucket}/${objectName}`;
  }
}
