// This adapter runs outside Next.js. No credentials or provider requests in the browser.
export function omniProvider(ai, model) {
  return {
    async submit(scene, source) {
      const task =
        scene.mode === "Edit video"
          ? "edit"
          : scene.mode === "Reference video"
            ? "reference_to_video"
            : "text_to_video";
      const input = [{ type: "text", text: scene.text }];
      if (task !== "text_to_video") {
        if (!source) throw Error("Missing source");
        input.unshift({ type: "video", mime_type: "video/mp4", data: source });
      }
      const operation = await ai.interactions.create(
        {
          model,
          input,
          background: true,
          generation_config: { video_config: { task } },
          response_format: {
            type: "video",
            delivery: "inline",
            duration: "8s",
            resolution: scene.resolution + "p",
            aspect_ratio: scene.aspect,
          },
        },
        { maxRetries: 0 },
      );
      if (!operation.id) throw Error("Provider ID missing");
      return operation.id;
    },
    async check(id) {
      const response = await ai.interactions.get(id);
      if (["queued", "in_progress"].includes(response.status)) return null;
      if (response.status !== "completed" || !response.output_video?.data)
        throw Error("No video returned");
      return Buffer.from(response.output_video.data, "base64");
    },
  };
}
