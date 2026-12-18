/** Local metadata check only. Browser support, not an inspection of the footage. */
export function validateClip(file) {
  return new Promise((resolve, reject) => {
    if (!file || file.size > 16777216 || file.size < 16)
      return reject(Error("Choose an MP4 file up to 16 MiB."));
    const v = document.createElement("video"),
      src = URL.createObjectURL(file);
    const finish = (error) => {
      clearTimeout(timer);
      v.onloadedmetadata = null;
      v.onerror = null;
      const length = Math.round(v.duration * 1000);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(src);
      if (error) reject(Error(error));
      else resolve(length);
    };
    const timer = setTimeout(() => finish("No video metadata found."), 12000);
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      const valid =
        v.duration >= 0.001 &&
        v.duration <= 180.04 &&
        v.videoWidth &&
        v.videoHeight;
      finish(valid ? "" : "Choose a playable MP4 up to three minutes.");
    };
    v.onerror = () => finish("Could not open this MP4. Try an H.264 encode.");
    v.src = src;
  });
}
