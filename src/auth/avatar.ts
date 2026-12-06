import { dataSources } from "../config/data-sources";

export function profileAvatarUrl(userId: string) {
  return `${dataSources.internalApi.baseUrl}/auth/profile/avatar/${encodeURIComponent(userId)}`;
}
