import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYouTubeVideoId,
  parseYouTubeInitialDataVideos,
  renderYouTubeWatchHtml,
} from './youtubeUtils';

test('extractYouTubeVideoId parses watch, shorts, embed, live, and youtu.be URLs', () => {
  assert.equal(
    extractYouTubeVideoId(new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5s')),
    'dQw4w9WgXcQ'
  );
  assert.equal(
    extractYouTubeVideoId(new URL('https://youtu.be/u7kdVe8q5zs?si=abc')),
    'u7kdVe8q5zs'
  );
  assert.equal(
    extractYouTubeVideoId(new URL('https://m.youtube.com/shorts/abcdefghijk')),
    'abcdefghijk'
  );
  assert.equal(
    extractYouTubeVideoId(new URL('https://www.youtube-nocookie.com/embed/12345678901')),
    '12345678901'
  );
  assert.equal(extractYouTubeVideoId(new URL('https://www.youtube.com/results?search_query=test')), null);
});

test('parseYouTubeInitialDataVideos extracts video cards from ytInitialData JSON', () => {
  const sampleHtml = `
    <html><script>var ytInitialData = ${JSON.stringify({
      contents: {
        twoColumnSearchResultsRenderer: {
          primaryContents: {
            sectionListRenderer: {
              contents: [
                {
                  videoRenderer: {
                    videoId: 'u7kdVe8q5zs',
                    title: { runs: [{ text: 'Minecraft Parkour Gameplay' }] },
                    ownerText: { runs: [{ text: 'Orbital Gaming' }] },
                    shortViewCountText: { simpleText: '4.1M views' },
                    lengthText: { simpleText: '30:53' },
                    thumbnail: { thumbnails: [{ url: 'https://i.ytimg.com/vi/u7kdVe8q5zs/hq720.jpg' }] },
                  },
                },
              ],
            },
          },
        },
      },
    })};</script></html>
  `;

  const videos = parseYouTubeInitialDataVideos(sampleHtml);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].id, 'u7kdVe8q5zs');
  assert.equal(videos[0].title, 'Minecraft Parkour Gameplay');
  assert.equal(videos[0].author, 'Orbital Gaming');
  assert.equal(videos[0].duration, '30:53');
});

test('renderYouTubeWatchHtml preserves deferred youtube-nocookie embed URLs with strict-origin-when-cross-origin', () => {
  const html = renderYouTubeWatchHtml({
    videoId: 'u7kdVe8q5zs',
    title: 'Minecraft Parkour',
    author: 'Orbital',
    relatedVideos: [],
  });
  assert.match(html, /data-embed-src="https:\/\/www\.youtube-nocookie\.com\/embed\/u7kdVe8q5zs/);
  assert.doesNotMatch(html, /<iframe[^>]*\ssrc="https:\/\/www\.youtube-nocookie\.com/);
  assert.match(html, /kestrel-yt-loading/);
  assert.match(html, /referrerpolicy="strict-origin-when-cross-origin"/);
  assert.match(html, /data-no-proxy="1"/);

  const directHtml = renderYouTubeWatchHtml({
    videoId: 'dQw4w9WgXcQ',
    title: 'Sample Video',
    author: 'Artist',
    streamUrl: '/api/proxy?url=https%3A%2F%2Fexample.com%2Fvideo.mp4',
    relatedVideos: [],
  });
  assert.match(directHtml, /id="kestrel-yt-video"[\s\S]*?preload="metadata"/);
  assert.match(directHtml, /id="btn-stream-mode"/);
  assert.match(directHtml, /id="btn-embed-mode"/);
});
