import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum WebhookEntity {
  ORDER = 'order',
  CUSTOMER = 'customer',
}

export enum WebhookAction {
  CREATE = 'create',
  UPDATE = 'update',
}

export enum WebhookStatus {
  NEW = 'new',
  PROCESSING = 'processing',
  FINISHED = 'finished',
  FAILED = 'failed',
}

@Entity('webhook_events')
export class WebhookEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column()
  shopDomain!: string;

  @Column({
    type: 'enum',
    enum: WebhookEntity,
  })
  entity!: WebhookEntity;

  @Column({
    type: 'enum',
    enum: WebhookAction,
  })
  action!: WebhookAction;

  @Column({ type: 'bigint', nullable: true })
  shopifyId!: bigint | null;

  @Column()
  topic!: string;

  @Index()
  @Column({ unique: true })
  shopifyWebhookId!: string;

  @Column({ type: 'jsonb' })
  payload!: Record<string, unknown>;

  @Column({
    type: 'enum',
    enum: WebhookStatus,
    default: WebhookStatus.NEW,
  })
  status!: WebhookStatus;

  @Column({ type: 'text', nullable: true })
  log!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
