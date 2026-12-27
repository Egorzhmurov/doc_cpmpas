import { useEffect, useRef, useState } from "react";
import { searchVideos } from "../services/api.js";

export default function useVideoMaterials({ language, documentId, selectedId, result, selected, graph }) {
  const [videoLanguage, setVideoLanguage] = useState(language);
  const [videos, setVideos] = useState(null);
  const [videoError, setVideoError] = useState("");
  const [videoLoading, setVideoLoading] = useState(false);
  const [activeVideo, setActiveVideo] = useState(null);
  const videoRequestIdRef = useRef(0);
  const videoCacheRef = useRef(new Map());

  useEffect(() => {
    if (!documentId || !selectedId) return undefined;
    loadVideos();
    return () => { videoRequestIdRef.current += 1; };
  }, [documentId, selectedId, videoLanguage]);

  function invalidateVideoRequest() {
    videoRequestIdRef.current += 1;
  }

  function clearVideoDisplay() {
    setVideos(null);
    setVideoError("");
    setVideoLoading(false);
    setActiveVideo(null);
  }

  function changeVideoLanguage(nextLanguage) {
    invalidateVideoRequest();
    setVideoLanguage(nextLanguage);
    clearVideoDisplay();
  }

  async function loadVideos(force = false) {
    if (!result || !selected || videoLoading) return;
    const cacheKey = JSON.stringify([graph.documentId, selected.id, videoLanguage]);
    if (!force && videoCacheRef.current.has(cacheKey)) {
      setVideos(videoCacheRef.current.get(cacheKey));
      setVideoError("");
      return;
    }
    setVideoLoading(true);
    setVideoError("");
    setVideos(null);
    const requestId = ++videoRequestIdRef.current;
    try {
      const next = await searchVideos({ documentId: graph.documentId, topicId: selected.id, language: videoLanguage });
      if (requestId === videoRequestIdRef.current) {
        videoCacheRef.current.set(cacheKey, next);
        setVideos(next);
      }
    } catch (requestError) {
      if (requestId === videoRequestIdRef.current) setVideoError({ code: requestError.code || "serverError", detail: requestError.detail || "" });
    } finally {
      if (requestId === videoRequestIdRef.current) setVideoLoading(false);
    }
  }

  return {
    videoLanguage, videos, videoError, videoLoading, activeVideo, setActiveVideo,
    invalidateVideoRequest, clearVideoDisplay, clearVideoCache: () => videoCacheRef.current.clear(),
    changeVideoLanguage, loadVideos,
  };
}
