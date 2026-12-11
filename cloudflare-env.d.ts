declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    AI_CLASSIFICATION_ENABLED?: string;
    OPENAI_API_KEY?: string;
    FORWARDING_ENABLED?: string;
    RESEND_API_KEY?: string;
    EMAIL_FROM?: string;
    EMAIL_REPLY_TO?: string;
    FORWARD_CONTACTS_JSON?: string;
  }
}
