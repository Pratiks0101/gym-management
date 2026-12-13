'use client'

import React, { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { Building2, Eye, Loader2 } from 'lucide-react'
import { updateGymProfile } from '@/app/actions/gym-settings'
import { GymBrandingManager } from '@/components/shared/GymBrandingManager'
import { ImagePreviewModal } from '@/components/shared/ImagePreviewModal'

export type GymProfileData = {
    id: string
    name: string
    phone: string
    email: string
    logo_url: string | null | undefined
    banner_url: string | null | undefined
    is_onboarded: boolean
}

export function GymProfileCard({ gym }: { gym: GymProfileData }) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()

    const [name, setName] = useState(gym.name)
    const [phone, setPhone] = useState(gym.phone)
    const [currentLogoUrl, setCurrentLogoUrl] = useState<string | null>(gym.logo_url ?? null)
    const [currentBannerUrl, setCurrentBannerUrl] = useState<string | null>(gym.banner_url ?? null)
    const [previewTarget, setPreviewTarget] = useState<{
        url: string
        title: string
        subtitle: string
    } | null>(null)
    const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        setStatusMsg(null)

        startTransition(async () => {
            const res = await updateGymProfile({
                name,
                phone,
                logo_url: currentLogoUrl,
                banner_url: currentBannerUrl,
            })

            if (!res.success) {
                setStatusMsg({ type: 'error', text: res.error || 'Failed to update gym profile' })
                return
            }

            setStatusMsg({ type: 'success', text: res.message || 'Gym profile updated successfully' })
            router.refresh()
        })
    }

    return (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
            <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-200/70 dark:border-emerald-800">
                        <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            Gym Profile
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Core details shown across your workspace and member views.
                        </p>
                    </div>
                </div>

                <span
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                        gym.is_onboarded
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                    }`}
                >
                    {gym.is_onboarded ? 'Onboarded' : 'Onboarding Pending'}
                </span>
            </div>

            {statusMsg && (
                <div
                    className={`p-3 rounded-xl text-xs border ${
                        statusMsg.type === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/60'
                    }`}
                >
                    {statusMsg.text}
                </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Gym Name
                        </label>
                        <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Iron Forge Fitness"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Contact Phone
                        </label>
                        <input
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="e.g. 9876543210"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                        />
                    </div>
                </div>

                {/* Visual Gym Branding (Logo & Banner) */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
                    <div>
                        <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Gym Branding
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Upload or remove your gym logo and cover banner.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Logo Preview */}
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                {currentLogoUrl ? (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setPreviewTarget({
                                                url: currentLogoUrl,
                                                title: name || 'Gym Logo',
                                                subtitle: 'Gym Logo Preview',
                                            })
                                        }
                                        className="relative w-12 h-12 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 shrink-0 cursor-pointer group"
                                        title="View logo"
                                    >
                                        <Image
                                            src={currentLogoUrl}
                                            alt={name || 'Gym Logo'}
                                            fill
                                            unoptimized
                                            className="object-cover"
                                        />
                                        <span className="sr-only">Preview logo</span>
                                    </button>
                                ) : (
                                    <div className="w-12 h-12 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-[11px] font-semibold text-slate-400 shrink-0">
                                        No Logo
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                        Gym Logo
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                        {currentLogoUrl ? 'Uploaded' : 'Not set'}
                                    </p>
                                </div>
                            </div>

                            {currentLogoUrl && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setPreviewTarget({
                                            url: currentLogoUrl,
                                            title: name || 'Gym Logo',
                                            subtitle: 'Gym Logo Preview',
                                        })
                                    }
                                    className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                                    aria-label="Preview logo"
                                >
                                    <Eye className="w-4 h-4" />
                                </button>
                            )}
                        </div>

                        {/* Banner Preview */}
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                {currentBannerUrl ? (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setPreviewTarget({
                                                url: currentBannerUrl,
                                                title: name || 'Gym Banner',
                                                subtitle: 'Gym Banner Preview',
                                            })
                                        }
                                        className="relative w-24 h-12 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 shrink-0 cursor-pointer"
                                        title="View banner"
                                    >
                                        <Image
                                            src={currentBannerUrl}
                                            alt={name || 'Gym Banner'}
                                            fill
                                            unoptimized
                                            className="object-cover"
                                        />
                                    </button>
                                ) : (
                                    <div className="w-24 h-12 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-[11px] font-semibold text-slate-400 shrink-0">
                                        No Banner
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                        Cover Banner
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                        {currentBannerUrl ? 'Uploaded' : 'Not set'}
                                    </p>
                                </div>
                            </div>

                            {currentBannerUrl && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setPreviewTarget({
                                            url: currentBannerUrl,
                                            title: name || 'Gym Banner',
                                            subtitle: 'Gym Banner Preview',
                                        })
                                    }
                                    className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                                    aria-label="Preview banner"
                                >
                                    <Eye className="w-4 h-4" />
                                </button>
                            )}
                        </div>
                    </div>

                    <GymBrandingManager
                        logoUrl={currentLogoUrl}
                        bannerUrl={currentBannerUrl}
                        onSuccess={({ kind, url }) => {
                            if (kind === 'logo') {
                                setCurrentLogoUrl(url ?? null)
                            } else {
                                setCurrentBannerUrl(url ?? null)
                            }
                            router.refresh()
                        }}
                    />
                </div>

                <div className="pt-2 flex justify-end">
                    <button
                        type="submit"
                        disabled={isPending}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors cursor-pointer"
                    >
                        {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                        Save Gym Profile
                    </button>
                </div>
            </form>

            <ImagePreviewModal
                imageUrl={previewTarget?.url ?? null}
                title={previewTarget?.title ?? ''}
                subtitle={previewTarget?.subtitle}
                onClose={() => setPreviewTarget(null)}
            />
        </section>
    )
}