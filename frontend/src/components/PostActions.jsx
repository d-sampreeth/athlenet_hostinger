import { useState } from 'react';
import { Heart, MessageSquare, Repeat2, Send, Share2, Trash2 } from 'lucide-react';
import { API } from '../api';
import { publicDisplayName, publicUsername } from '../utils/publicIdentity';

function errorMessage(error, fallback) {
  return error.response?.data?.detail || fallback;
}

function PostActionCount({ value }) {
  const count = Number(value) || 0;
  const compact = new Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(count);

  return (
    <span className="tabular-nums" title={String(count)}>
      <span className="lg:hidden">{compact}</span>
      <span className="hidden lg:inline">{count}</span>
    </span>
  );
}

export default function PostActions({ post, currentUserId, onDeleted, onReposted }) {
  const [liked, setLiked] = useState(post.liked);
  const [likeCount, setLikeCount] = useState(post.likes_count || 0);
  const [commentsCount, setCommentsCount] = useState(post.comments_count || 0);
  const [reposted, setReposted] = useState(Boolean(post.reposted));
  const [repostsCount, setRepostsCount] = useState(post.reposts_count || 0);
  const [comments, setComments] = useState([]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shareStatus, setShareStatus] = useState('');

  const toggleLike = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await API.post(`/posts/${post.id}/like/`);
      setLiked(response.data.liked);
      setLikeCount(response.data.count);
    } catch (e) {
      setError(errorMessage(e, 'Unable to update your like.'));
    } finally {
      setBusy(false);
    }
  };

  const toggleComments = async () => {
    const opening = !commentsOpen;
    setCommentsOpen(opening);
    setError('');
    if (!opening || commentsLoaded) return;

    try {
      const response = await API.get(`/posts/${post.id}/comments/`);
      setComments(response.data);
      setCommentsCount(response.data.length);
      setCommentsLoaded(true);
    } catch (e) {
      setError(errorMessage(e, 'Unable to load comments.'));
    }
  };

  const submitComment = async (event) => {
    event.preventDefault();
    const text = commentText.trim();
    if (!text) return;

    setBusy(true);
    setError('');
    try {
      const response = await API.post(`/posts/${post.id}/comments/`, { text });
      setComments((current) => [...current, response.data]);
      setCommentsCount((count) => count + 1);
      setCommentsLoaded(true);
      setCommentText('');
      setCommentsOpen(true);
    } catch (e) {
      setError(errorMessage(e, 'Unable to post your comment.'));
    } finally {
      setBusy(false);
    }
  };

  const toggleRepost = async () => {
    setBusy(true);
    setError('');
    try {
      const response = reposted
        ? await API.delete(`/posts/${post.id}/repost/`)
        : await API.post(`/posts/${post.id}/repost/`);
      setReposted(response.data.reposted);
      setRepostsCount(response.data.count);
      onReposted?.();
    } catch (e) {
      setError(errorMessage(e, 'Unable to update your repost.'));
    } finally {
      setBusy(false);
    }
  };

  const sharePost = async () => {
    setError('');
    setShareStatus('');
    const username = publicUsername(post.author?.username);
    const shareUrl = username
      ? new URL(`/profile/${encodeURIComponent(username)}#post-${post.id}`, window.location.origin).toString()
      : new URL(`/#post-${post.id}`, window.location.origin).toString();

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Post by ${publicDisplayName(post.author)}`,
          text: post.content,
          url: shareUrl,
        });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }

    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
      await navigator.clipboard.writeText(shareUrl);
      setShareStatus('Post link copied.');
    } catch {
      setError('Unable to share or copy this post link.');
    }
  };

  const deletePost = async () => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    setBusy(true);
    setError('');
    try {
      await API.delete(`/posts/${post.id}/`);
      onDeleted?.(post.id);
    } catch (e) {
      setError(errorMessage(e, 'Unable to delete this post.'));
    } finally {
      setBusy(false);
    }
  };

  const actionButtonClass = 'flex min-h-11 w-full min-w-0 items-center justify-center gap-1 px-1 text-xs font-bold whitespace-nowrap disabled:opacity-50 lg:min-h-0 lg:w-auto lg:justify-start lg:gap-2 lg:px-0 lg:text-sm';

  return (
    <>
      <div className="grid min-w-0 grid-cols-4 gap-1 border-t border-slate-100 px-3 py-2 text-sm lg:flex lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-2 lg:px-5 lg:py-3">
        <button
          type="button"
          onClick={toggleLike}
          disabled={busy}
          aria-pressed={liked}
          className={`${actionButtonClass} ${liked ? 'text-orange-600' : 'text-slate-500'}`}
          aria-label={`Like (${likeCount})`}
          title={`Like (${likeCount})`}
        >
          <Heart className="shrink-0" size={20} fill={liked ? 'currentColor' : 'none'} />
          <span className="hidden lg:inline">Like</span>
          <PostActionCount value={likeCount} />
        </button>
        <button
          type="button"
          onClick={toggleComments}
          className={`${actionButtonClass} text-slate-500 hover:text-orange-600`}
          aria-expanded={commentsOpen}
          aria-label={`Comment (${commentsCount})`}
          title={`Comment (${commentsCount})`}
        >
          <MessageSquare className="shrink-0" size={20} />
          <span className="hidden lg:inline">Comment</span>
          <PostActionCount value={commentsCount} />
        </button>
        {String(currentUserId) !== String(post.author?.id) && (
          <button
            type="button"
            onClick={toggleRepost}
            disabled={busy}
            aria-pressed={reposted}
            aria-label={`${reposted ? 'Undo repost' : 'Repost'} (${repostsCount})`}
            title={`${reposted ? 'Undo repost' : 'Repost'} (${repostsCount})`}
            className={`${actionButtonClass} ${reposted ? 'text-emerald-700' : 'text-slate-500 hover:text-orange-600'}`}
          >
            <Repeat2 className="shrink-0" size={20} />
            <span className="hidden lg:inline">{reposted ? 'Reposted' : 'Repost'}</span>
            <PostActionCount value={repostsCount} />
          </button>
        )}
        <button
          type="button"
          onClick={sharePost}
          aria-label="Share post"
          title="Share post"
          className={`${actionButtonClass} text-slate-500 hover:text-orange-600`}
        >
          <Share2 className="shrink-0" size={20} />
          <span className="hidden lg:inline">Share</span>
        </button>
        {currentUserId === post.author?.id && (
          <button
            type="button"
            onClick={deletePost}
            disabled={busy}
            className="ml-auto flex min-h-11 w-full min-w-0 items-center justify-center gap-1 px-1 text-xs font-bold whitespace-nowrap text-slate-500 hover:text-red-600 disabled:opacity-50 lg:min-h-0 lg:w-auto lg:justify-start lg:gap-2 lg:px-0 lg:text-sm"
            aria-label="Delete post"
            title="Delete post"
          >
            <Trash2 className="shrink-0" size={18} />
            <span className="hidden lg:inline">Delete</span>
          </button>
        )}
      </div>

      {error && <p role="alert" className="px-5 pb-3 text-sm text-red-600">{error}</p>}
      {shareStatus && <p role="status" className="px-5 pb-3 text-sm text-emerald-700">{shareStatus}</p>}

      {commentsOpen && (
        <div className="border-t border-slate-100 bg-slate-50 px-5 py-4">
          <div className="space-y-3">
            {comments.map((comment) => (
              <div key={comment.id} className="text-sm">
                <span className="font-bold text-slate-800">{publicDisplayName(comment.user)}</span>
                <span className="ml-2 text-slate-600">{comment.text}</span>
              </div>
            ))}
            {commentsLoaded && comments.length === 0 && (
              <p className="text-sm text-slate-500">No comments yet. Start the conversation.</p>
            )}
          </div>
          <form onSubmit={submitComment} className="mt-4 flex gap-2">
            <input
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
              maxLength={10000}
              placeholder="Write a comment..."
              aria-label="Write a comment"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400"
            />
            <button
              type="submit"
              disabled={busy || !commentText.trim()}
              aria-label="Post comment"
              className="rounded-xl bg-orange-500 px-3 text-white hover:bg-orange-600 disabled:opacity-50"
            >
              <Send size={17} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
