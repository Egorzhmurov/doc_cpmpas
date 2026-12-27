import YouTubePlayer from "./YouTubePlayer.jsx";

export default function VideoMaterials({
  t, locale, result, selected, videoLanguage, onLanguageChange, onSearch, videoLoading,
  videoError, errorText, onReanalyze, videos, activeVideo, onPlay, onClose, onEnded,
}) {
  const searchTopic = videoLanguage === "uk" && selected?.search_query_uk
    ? selected.search_query_uk
    : selected?.search_query || [result?.graph.title, selected?.label].filter(Boolean).join(" ");
  const searchParams = new URLSearchParams({ search_query: `${searchTopic} ${videoLanguage === "uk" ? "українською" : "tutorial"}` });
  return <section className="video-materials">
    <h3>{t.whatToWatch}</h3>
    <p>{t.videoDisclosure}</p>
    <div className="video-controls">
      <label>{t.videoLanguage} <select value={videoLanguage} onChange={(event) => onLanguageChange(event.target.value)}><option value="en">English</option><option value="uk">Українська</option></select></label>
      <button type="button" className="analyze-button" onClick={onSearch} disabled={!result || !selected || videoLoading}>{videoLoading ? t.searchingVideos : t.findVideos}</button>
    </div>
    {videoError && <p role="alert" className="ask-error">{errorText(videoError)}</p>}
    {videoError?.code === "documentExpired" && <button type="button" className="analyze-button" onClick={onReanalyze}>{t.reanalyzeDocument}</button>}
    {videoLoading && <p role="status">{t.searchingVideos}</p>}
    {videos && !videos.length && <p>{t.noVideos}</p>}
    {result && selected && !videoLoading && (videoError || (videos && !videos.length)) && <p>
      <a href={`https://www.youtube.com/results?${searchParams}`} target="_blank" rel="noopener noreferrer">{t.searchOnYouTube} ↗</a>
      {" "}{t.searchOnYouTubeNote}
    </p>}
    {activeVideo && <YouTubePlayer key={`${activeVideo.topicId}:${activeVideo.video.id}`} video={activeVideo.video} t={t} onClose={onClose} onEnded={() => onEnded(activeVideo)} />}
    {videos?.map((video) => <article className="video-result" key={video.id}>
      <button type="button" className="video-thumbnail" onClick={() => onPlay(video)} aria-label={`${t.playVideo}: ${video.title}`}>
        <img src={`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />
      </button>
      <div className="video-details"><button type="button" className="video-play-link" onClick={() => onPlay(video)}>{video.title} ▶</button><small>{video.channel} · {new Date(video.publishedAt).toLocaleDateString(locale)} · {t[video.languageStatus === "audio" ? "videoAudioLanguage" : video.languageStatus === "metadata" ? "videoMetadataLanguage" : "videoUnknownLanguage"]}</small><a href={video.url}>{t.openVideo} ↗</a></div>
    </article>)}
  </section>;
}
