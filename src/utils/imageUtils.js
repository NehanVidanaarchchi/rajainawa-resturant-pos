export async function compressImage(file, maxLength = 200000, {
  maxWidth = 480, maxHeight = 480, initialQuality = 0.8, qualityStep = 0.1,
} = {}) {
  if (!file) {
    throw new Error("Select an image.");
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (!allowedTypes.includes(file.type)) {
    throw new Error(
      "Only JPG, PNG and WebP images are supported."
    );
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new Error(
      "Image must be smaller than 10 MB."
    );
  }

  const image = new Image();

  const url = URL.createObjectURL(file);

  try {
    image.src = url;

    await image.decode();

    const canvas =
      document.createElement("canvas");

    const scale = Math.min(
      maxWidth / image.width,
      maxHeight / image.height,
      1
    );

    canvas.width = Math.max(
      1,
      Math.round(image.width * scale)
    );

    canvas.height = Math.max(
      1,
      Math.round(image.height * scale)
    );

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error(
        "Image processing is unavailable."
      );
    }

    context.fillStyle = "#ffffff";

    context.fillRect(
      0,
      0,
      canvas.width,
      canvas.height
    );

    context.drawImage(
      image,
      0,
      0,
      canvas.width,
      canvas.height
    );

    let quality = initialQuality;

    let result = canvas.toDataURL(
      "image/jpeg",
      quality
    );

    while (
      result.length > maxLength &&
      quality > 0.25
    ) {
      quality = Math.max(0.25, quality - qualityStep);

      result = canvas.toDataURL(
        "image/jpeg",
        quality
      );
    }

    if (result.length > maxLength) {
      throw new Error(
        "Image is too large. Select a smaller image."
      );
    }

    return result;
  } finally {
    URL.revokeObjectURL(url);
  }
}
