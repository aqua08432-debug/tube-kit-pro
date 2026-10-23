"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Layers, HelpCircle, Menu, ChevronRight, Home, Shield, Crown } from "lucide-react";

interface TopNavProps {
    onMenuClick: () => void;
}

function getBreadcrumb(pathname: string): string[] {
    if (pathname === "/") return ["Home"];
    return [
        "Home",
        ...pathname
            .slice(1)
            .split("/")
            .map((s) => s.replace(/-/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())),
    ];
}

export default function TopNav({ onMenuClick }: TopNavProps) {
    const pathname = usePathname();
    const crumbs = getBreadcrumb(pathname);

    return (
        <header
            className="flex items-center justify-between px-6 py-4 sticky top-0 z-30"
            style={{
                background: "rgba(10,10,10,0.85)",
                backdropFilter: "blur(20px)",
                borderBottom: "1px solid rgba(255,255,255,0.05)",
                minHeight: "64px",
            }}
        >
            {/* Left: hamburger + breadcrumb */}
            <div className="flex items-center gap-4">
                <button
                    onClick={onMenuClick}
                    className="lg:hidden p-2 rounded-lg btn-ghost"
                    aria-label="Open menu"
                >
                    <Menu size={18} />
                </button>

                <nav className="flex items-center gap-1.5" aria-label="Breadcrumb">
                    {crumbs.map((crumb, i) => (
                        <span key={i} className="flex items-center gap-1.5">
                            {i === 0 && (
                                <Link href="/" className="flex items-center gap-1" style={{ textDecoration: "none" }}>
                                    <Home size={13} style={{ color: "#606060" }} />
                                </Link>
                            )}
                            {i > 0 && <ChevronRight size={12} style={{ color: "#3a3a3a" }} />}
                            <span
                                style={{
                                    fontSize: "13px",
                                    color: i === crumbs.length - 1 ? "#fff" : "#606060",
                                    fontWeight: i === crumbs.length - 1 ? 500 : 400,
                                    textTransform: "capitalize",
                                }}
                            >
                                {crumb}
                            </span>
                        </span>
                    ))}
                </nav>
            </div>

            {/* Right: working navigation actions */}
            <div className="flex items-center gap-2">
                <Link
                    href="/more-tools"
                    className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 rounded-lg"
                    style={{ fontSize: "12.5px", textDecoration: "none" }}
                >
                    <Layers size={14} style={{ color: "#FF2D2D" }} />
                    <span className="hidden sm:inline">43+ Tools Directory</span>
                </Link>

                <Link
                    href="/about"
                    className="p-2 rounded-lg btn-ghost"
                    aria-label="About & Help"
                    title="About TubeKit Pro"
                    style={{ textDecoration: "none" }}
                >
                    <HelpCircle size={17} />
                </Link>

                <Link
                    href="/admin"
                    className="p-2 rounded-lg btn-ghost"
                    aria-label="Admin Console"
                    title="Admin Diagnostics"
                    style={{ textDecoration: "none" }}
                >
                    <Shield size={17} />
                </Link>

                <Link
                    href="/pricing"
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg"
                    style={{
                        background: "rgba(255,45,45,0.1)",
                        border: "1px solid rgba(255,45,45,0.25)",
                        textDecoration: "none",
                    }}
                >
                    <Crown size={14} style={{ color: "#FF2D2D" }} />
                    <span style={{ fontSize: "12.5px", fontWeight: 600, color: "#fff" }}>Pro</span>
                </Link>
            </div>
        </header>
    );
}
