import type { StrangerMessages } from "./global-chat";

export type InviteGateInput = {
  strangers: StrangerMessages;
  requests: boolean;
  discover: "room" | "id" | "off";
  isFriend: boolean;
  isFollowed: boolean;
  blocked: boolean;
};

/** Whether this device should accept an incoming friend request. */
export function allowFriendInvite(input: InviteGateInput) {
  if (input.blocked || input.discover === "off" || !input.requests) return false;
  if (input.strangers === "everyone" || input.strangers === "none") return true;
  if (input.strangers === "followed") return input.isFriend || input.isFollowed;
  return input.isFriend;
}

export function inviteRefuseCopy(strangers: StrangerMessages) {
  if (strangers === "friends") return "Friend requests from people who are not already friends stay closed.";
  if (strangers === "followed") return "Friend requests stay closed unless you already follow that person.";
  return "Friend requests are closed on this device.";
}
