export interface NavItem {
    label: string;
    href: string;
    icon: string;
    featured?: boolean;
    badge?: string;
}

export interface NavGroup {
    title: string;
    items: NavItem[];
}

export const navGroups: NavGroup[] = [
    {
        title: "Download & Transcripts",
        items: [
            { label: "All 43+ Tools Hub", href: "/more-tools", icon: "Layers", badge: "43+" },
            { label: "Video Downloader", href: "/youtube-downloader", icon: "Download", featured: true, badge: "HOT" },
            { label: "YouTube to MP3", href: "/youtube-to-mp3", icon: "Music", badge: "PRO" },
            { label: "Audio Downloader", href: "/youtube-audio-downloader", icon: "Headphones" },
            { label: "YouTube to MP4", href: "/youtube-to-mp4", icon: "Video" },
            { label: "Thumbnail Downloader", href: "/youtube-thumbnail-downloader", icon: "ImageIcon" },
            { label: "Transcript Extract", href: "/youtube-transcript", icon: "FileText" },
            { label: "AI Summarizer", href: "/youtube-summarizer", icon: "Sparkles", badge: "AI" },
            { label: "YouTube to Notes", href: "/youtube-to-notes", icon: "NotebookPen" },
            { label: "Video Subtitles", href: "/youtube-subtitle", icon: "Captions" },
        ],
    },
    {
        title: "Core Featured Tools",
        items: [
            { label: "Monetization Checker", href: "/youtube-monetization-checker", icon: "ScanSearch", badge: "HOT" },
            { label: "Channel ID Finder", href: "/youtube-channel-id-finder", icon: "Hash" },
            { label: "YouTube Image Tool", href: "/youtube-image-tool", icon: "Image" },
            { label: "Tag Extractor", href: "/youtube-tag-extractor", icon: "FileCode" },
            { label: "Money Calculator", href: "/youtube-money-calculator", icon: "BarChart2" },
            { label: "Shadowban Detector", href: "/youtube-shadowban-detector", icon: "ScanSearch" },
        ],
    },
    {
        title: "Engagement & Comments",
        items: [
            { label: "Comments Viewer", href: "/youtube-comments-viewer", icon: "MessageSquare" },
            { label: "Dislike Checker", href: "/youtube-dislike-checker", icon: "BarChart2" },
            { label: "Like Counter", href: "/youtube-like-counter", icon: "Sparkles" },
            { label: "Comment Finder", href: "/youtube-comment-finder", icon: "Search" },
            { label: "Comment Sentiment", href: "/youtube-comment-sentiment", icon: "Sparkles", badge: "AI" },
            { label: "Comment Generator", href: "/youtube-comment-generator", icon: "Wand2" },
        ],
    },
    {
        title: "Video Info & Metadata",
        items: [
            { label: "Description Viewer", href: "/youtube-description-viewer", icon: "FileText" },
            { label: "Thumbnail Viewer", href: "/youtube-thumbnail-viewer", icon: "ImageIcon" },
            { label: "Private Video Checker", href: "/youtube-private-video-checker", icon: "ScanSearch" },
            { label: "Link Viewer", href: "/youtube-link-viewer", icon: "Globe" },
            { label: "Private YouTube Viewer", href: "/private-youtube-viewer", icon: "Monitor" },
            { label: "Channel History Viewer", href: "/youtube-channel-history-viewer", icon: "BookOpen" },
            { label: "Embed Viewer", href: "/youtube-embed-viewer", icon: "Code" },
            { label: "Age Restricted Viewer", href: "/age-restricted-youtube-viewer", icon: "Monitor" },
            { label: "Metadata Viewer", href: "/youtube-metadata-viewer", icon: "FileCode" },
            { label: "Upload Date Finder", href: "/youtube-upload-date-finder", icon: "FileSearch" },
            { label: "Deleted Video Finder", href: "/deleted-youtube-video-finder", icon: "ScanSearch" },
        ],
    },
    {
        title: "SEO, Tags & Growth",
        items: [
            { label: "SEO Score Checker", href: "/youtube-seo-score-checker", icon: "FileBarChart", badge: "SEO" },
            { label: "Keyword Finder", href: "/youtube-keyword-finder", icon: "Search" },
            { label: "YouTube URL Finder", href: "/youtube-url-finder", icon: "Globe2" },
            { label: "Tag Finder", href: "/youtube-tag-finder", icon: "Hash" },
            { label: "Rank Checker", href: "/youtube-rank-checker", icon: "BarChart2" },
            { label: "Find YouTube Channel", href: "/find-youtube-channel", icon: "Search" },
            { label: "Channel Ideas", href: "/youtube-channel-ideas", icon: "Sparkles" },
            { label: "Hashtag Generator", href: "/youtube-hashtag-generator", icon: "Hash" },
            { label: "Clickbait Title Gen", href: "/clickbait-title-generator", icon: "Type" },
        ],
    },
    {
        title: "Revenue & Calculators",
        items: [
            { label: "Watch Time Calculator", href: "/youtube-watch-time-calculator", icon: "BarChart2" },
            { label: "Views to Money", href: "/youtube-views-to-money", icon: "BarChart2" },
            { label: "Video Money Calc", href: "/youtube-video-money-calculator", icon: "BarChart2" },
            { label: "Advanced Money Calc", href: "/advanced-youtube-money-calculator", icon: "FileBarChart" },
            { label: "Live Stream Calc", href: "/youtube-live-stream-calculator", icon: "Monitor" },
        ],
    },
    {
        title: "Audio & Channel Tools",
        items: [
            { label: "YouTube BPM Finder", href: "/youtube-bpm-finder", icon: "AudioWaveform", badge: "NEW" },
            { label: "Royalty-Free Music", href: "/royalty-free-music", icon: "Music" },
            { label: "YouTube Without Ads", href: "/youtube-without-ads", icon: "Monitor" },
            { label: "Profile Downloader", href: "/youtube-profile-downloader", icon: "Image" },
            { label: "Live Subscriber Count", href: "/live-subscriber-count", icon: "Sparkles" },
            { label: "YouTube Insight Card", href: "/youtube-insight-card", icon: "LayoutTemplate" },
        ],
    },
    {
        title: "PDF & Document Suite",
        items: [
            { label: "All PDF Tools", href: "/pdf-tools", icon: "Files" },
            { label: "PDF Chat AI", href: "/pdf-chat", icon: "MessageSquare", badge: "NEW" },
            { label: "Merge PDF", href: "/merge-pdf", icon: "Layers" },
            { label: "Split PDF", href: "/split-pdf", icon: "Scissors" },
            { label: "Compress PDF", href: "/compress-pdf", icon: "Minimize2" },
            { label: "PDF to Word", href: "/pdf-to-word", icon: "FileEdit" },
            { label: "PDF to Excel", href: "/pdf-to-excel", icon: "BarChart2" },
            { label: "PDF to PPT", href: "/pdf-to-ppt", icon: "Monitor" },
            { label: "PDF to Image", href: "/pdf-to-image", icon: "ImageIcon" },
            { label: "JPG to PDF", href: "/jpg-to-pdf", icon: "Image" },
        ],
    },
    {
        title: "Media Utilities",
        items: [
            { label: "Background Remover", href: "/bg-remover", icon: "Image", badge: "NEW" },
            { label: "HEIC Converter", href: "/heic-converter", icon: "ImageIcon" },
            { label: "Banner Studio", href: "/ai-image-generator", icon: "Palette" },
            { label: "Storyboard Planner", href: "/ai-video-generator", icon: "Clapperboard" },
        ],
    },
];

export const featuredTools = [
    { label: "Video Downloader", href: "/youtube-downloader", icon: "Download", description: "Download any YouTube video in up to 4K quality." },
    { label: "Monetization Checker", href: "/youtube-monetization-checker", icon: "ScanSearch", description: "Check monetization signals & YPP thresholds." },
    { label: "AI Summarizer", href: "/youtube-summarizer", icon: "Sparkles", description: "Get instant AI-generated video summaries." },
    { label: "PDF Chat", href: "/pdf-chat", icon: "MessageSquare", description: "Chat with your PDF documents using AI." },
    { label: "Background Remover", href: "/bg-remover", icon: "Image", description: "Remove image backgrounds locally with rembg." },
];
