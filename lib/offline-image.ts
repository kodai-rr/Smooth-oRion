export const OFFLINE_IMAGE_WARN = "No network connection. The image was not uploaded.";
export const OFFLINE_FILE_WARN = "No network connection. The file was not uploaded.";
export const DISCONNECTED_FILE_WARN = "You are not connected to Global Chat. Connect before uploading a file.";

export function deviceOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export function imageFile(file: File) {
  const name = file.name || "";
  return file.type.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(name);
}
