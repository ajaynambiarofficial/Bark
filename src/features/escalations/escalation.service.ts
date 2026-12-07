import { escalationApiService } from "./escalation.api-service";
import { escalationService as mockEscalationService } from "./escalation.mock-service";

export const escalationService = import.meta.env.VITE_USE_MOCK_AUTH === "true"
  ? mockEscalationService
  : { ...escalationApiService, resetDemoData: () => [] };

export const escalationAttachmentService = import.meta.env.VITE_USE_MOCK_AUTH === "true"
  ? {
      getAttachmentStatus: async () => ({ configured: false, authorized: false, ready: false, connectedEmail: null }),
      uploadAttachment: async () => { throw new Error("File uploads are unavailable in demo mode. Sign in to the online Bark app to upload attachments."); },
      uploadCommentAttachment: (...args: Parameters<typeof mockEscalationService.uploadCommentAttachment>) => mockEscalationService.uploadCommentAttachment(...args),
    }
  : escalationApiService;
