import { Card, CardContent, CardHeader } from '@/components/ui/card'

function Skeleton({ className = '' }: { className?: string }) {
    return <div className={`animate-pulse rounded-md bg-muted/60 ${className}`} />
}

export default function PostersLoading() {
    return (
        <div className="space-y-6 p-6">
            {/* Page Header */}
            <div className="space-y-2">
                <Skeleton className="h-8 w-64" />
                <Skeleton className="h-4 w-96 max-w-full" />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left: Poster Studio Controls */}
                <Card className="lg:col-span-7">
                    <CardHeader className="pb-4">
                        <Skeleton className="h-6 w-60" />
                    </CardHeader>
                    <CardContent className="space-y-5">
                        {/* Mode Toggle */}
                        <div className="flex flex-wrap gap-2">
                            <Skeleton className="h-10 w-48" />
                            <Skeleton className="h-10 w-40" />
                        </div>

                        {/* Export Size */}
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-24" />
                            <div className="grid grid-cols-3 gap-2">
                                <Skeleton className="h-16 w-full rounded-md" />
                                <Skeleton className="h-16 w-full rounded-md" />
                                <Skeleton className="h-16 w-full rounded-md" />
                            </div>
                        </div>

                        {/* Festival Presets */}
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-32" />
                            <div className="flex flex-wrap gap-2">
                                {Array.from({ length: 9 }).map((_, idx) => (
                                    <Skeleton key={idx} className="h-8 w-24 rounded-md" />
                                ))}
                            </div>
                        </div>

                        {/* Headline & Badge */}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Skeleton className="h-4 w-20" />
                                <Skeleton className="h-10 w-full" />
                            </div>
                            <div className="space-y-1.5">
                                <Skeleton className="h-4 w-16" />
                                <Skeleton className="h-10 w-full" />
                            </div>
                        </div>

                        {/* Headline Font & Color */}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Skeleton className="h-4 w-28" />
                                <div className="flex flex-wrap gap-1.5">
                                    <Skeleton className="h-8 w-24" />
                                    <Skeleton className="h-8 w-24" />
                                    <Skeleton className="h-8 w-28" />
                                    <Skeleton className="h-8 w-20" />
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <Skeleton className="h-4 w-28" />
                                <div className="flex items-center gap-2 pt-1">
                                    {Array.from({ length: 6 }).map((_, idx) => (
                                        <Skeleton key={idx} className="h-6 w-6 rounded-full" />
                                    ))}
                                    <Skeleton className="h-7 w-9 rounded" />
                                </div>
                            </div>
                        </div>

                        {/* Greeting / Message */}
                        <div className="space-y-1.5">
                            <Skeleton className="h-4 w-36" />
                            <Skeleton className="h-10 w-full" />
                        </div>

                        {/* Branding Footer Fields */}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Skeleton className="h-4 w-20" />
                                <Skeleton className="h-10 w-full" />
                            </div>
                            <div className="space-y-1.5">
                                <Skeleton className="h-4 w-16" />
                                <Skeleton className="h-10 w-full" />
                            </div>
                            <div className="space-y-1.5">
                                <Skeleton className="h-4 w-20" />
                                <Skeleton className="h-10 w-full" />
                            </div>
                            <div className="space-y-1.5">
                                <Skeleton className="h-4 w-32" />
                                <Skeleton className="h-10 w-full" />
                            </div>
                        </div>

                        {/* Uploads */}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Skeleton className="h-24 w-full rounded-lg" />
                            <Skeleton className="h-24 w-full rounded-lg" />
                            <Skeleton className="h-24 w-full rounded-lg sm:col-span-2" />
                        </div>

                        <Skeleton className="h-5 w-72 max-w-full" />
                    </CardContent>
                </Card>

                {/* Right: Live Preview */}
                <Card className="lg:col-span-5">
                    <CardHeader className="pb-4">
                        <Skeleton className="h-6 w-32" />
                    </CardHeader>
                    <CardContent className="flex flex-col items-center gap-4">
                        <Skeleton className="aspect-9/16 max-h-160 w-full rounded-xl" />
                        <div className="flex w-full gap-2">
                            <Skeleton className="h-10 flex-1" />
                            <Skeleton className="h-10 flex-1" />
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}