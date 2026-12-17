import { Schema, model, models, type Document, type Model } from 'mongoose';

export interface BuddyChartPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  isForecast?: boolean;
}

export interface BuddyChartSpec {
  title: string;
  subtitle?: string;
  type: 'line' | 'bar';
  valuePrefix?: string;
  valueSuffix?: string;
  primaryLabel: string;
  secondaryLabel?: string;
  points: BuddyChartPoint[];
}

export interface ChatMessageDoc {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolsUsed?: string[];
  charts?: BuddyChartSpec[];
  sources?: string[];
  createdAt: Date;
}

export interface ChatSessionDoc extends Document {
  userId: string;
  title: string;
  stockContext?: string;
  messages: ChatMessageDoc[];
  createdAt: Date;
  updatedAt: Date;
}

const ChatMessageSchema = new Schema<ChatMessageDoc>(
  {
    id: { type: String, required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    toolsUsed: [{ type: String }],
    charts: [{ type: Schema.Types.Mixed }],
    sources: [{ type: String }],
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const ChatSessionSchema = new Schema<ChatSessionDoc>(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, default: 'New Research Chat' },
    stockContext: { type: String, uppercase: true, trim: true },
    messages: { type: [ChatMessageSchema], default: [] },
  },
  { timestamps: true }
);

ChatSessionSchema.index({ userId: 1, updatedAt: -1 });

export const ChatSession: Model<ChatSessionDoc> =
  (models?.ChatSession as Model<ChatSessionDoc>) ||
  model<ChatSessionDoc>('ChatSession', ChatSessionSchema);
