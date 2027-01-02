'use client'

import Link from "next/link"
import { GymUserRole } from "@/lib/supabase/auth-context"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { 
    LayoutDashboard, 
    Users, 
    CreditCard, 
    QrCode, 
    Dumbbell,
    Receipt,
    IndianRupee,
    UserCog,
    Settings,
    Presentation,
    Wallet,
} from "lucide-react"

import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarRail,
    useSidebar,
} from "@/components/ui/sidebar"

import { getInitials } from "@/lib/utils"
import { LogoutButton } from "./auth/Logout"

type PreviewTarget = {
    url: string
    title: string
    subtitle?: string
}

type AppSidebarProps = {
    gymName: string
    userEmail?: string
    role: GymUserRole
    staffName?: string | null
    logoUrl?: string | null
    onPreviewImage?: (target: PreviewTarget) => void
}
const ALL_NAV_ITEMS = [
        { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, ownerOnly: false },
        { label: "Members", href: "/dashboard/members", icon: Users, ownerOnly: false },
        { label: "Plans", href: "/dashboard/plans", icon: CreditCard, ownerOnly: true },
        { label: "Payments", href: "/dashboard/payments", icon: IndianRupee, ownerOnly: true },
        { label: "Expenses", href: "/dashboard/expenses", icon: Wallet, ownerOnly: true },
        { label: "Attendance", href: "/dashboard/attendance", icon: QrCode, ownerOnly: false },
        { label: "Staff", href: "/dashboard/staff", icon: UserCog, ownerOnly: true },
        { label: "Receipt Settings", href: "/dashboard/receipt-settings", icon: Receipt, ownerOnly: true },
        { label: "Posters", href: "/dashboard/posters", icon: Presentation, ownerOnly: true },
        { label: "Settings", href: "/dashboard/settings", icon: Settings, ownerOnly: true },
    ]

export function AppSidebar({ gymName, userEmail, logoUrl, onPreviewImage, role, staffName }: AppSidebarProps) {
    const pathname = usePathname()
    const { setOpenMobile } = useSidebar()

    const navItems = ALL_NAV_ITEMS.filter(
        (item) => role === 'owner' || !item.ownerOnly
    )

    const initials = getInitials(gymName)
    const roleLabel = role === 'owner' ? 'Owner' : staffName || 'Trainer'

    const handleLogoClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if(!logoUrl || !onPreviewImage) return
        e.preventDefault()
        e.stopPropagation()
        onPreviewImage({
            url: logoUrl,
            title: `${gymName} Logo`,
            subtitle: userEmail || roleLabel,
        })
    }

    return (
        <Sidebar collapsible="icon" className="border-r border-slate-200 dark:border-slate-800">
            {/* Header with Gym Branding */}
            <SidebarHeader className="border-b border-slate-200 dark:border-slate-800">
                <SidebarMenu>
                    <SidebarMenuItem className="cursor-pointer">
                        <Link href="/dashboard">
                            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
                                <div 
                                    onClick={handleLogoClick}
                                    title={logoUrl ? "Click to preview logo" : gymName}
                                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0 overflow-hidden"
                                >
                                    {logoUrl ? (
                                        <Image 
                                            src={logoUrl}
                                            alt={`${gymName} Logo`}
                                            width={36}
                                            height={36}
                                            unoptimized
                                            className="h-full w-full object-cover"
                                        />
                                    ) : (
                                        <Dumbbell className="h-5 w-5" />
                                    )}
                                </div>
                                <div className="grid flex-1 text-left text-sm leading-tight truncate group-data-[collapsible=icon]:hidden">
                                    <span className="truncate font-extrabold text-slate-900 dark:text-white">
                                        {gymName}
                                    </span>
                                    <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                                        {userEmail}
                                    </span>
                                </div>
                            </SidebarMenuButton>
                        </Link>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            {/* Main Navigation Links */}
            <SidebarContent className="py-2">
                <SidebarMenu className="px-2 space-y-1">
                    {navItems.map((item) => {
                        const Icon = item.icon
                        
                        // Smart Path Matching Fix
                        const isActive = item.href === "/dashboard" 
                            ? pathname === "/dashboard"
                            : pathname.startsWith(item.href)

                        return (
                            <SidebarMenuItem key={item.href} className="cursor-pointer">
                                <Link 
                                    href={item.href} 
                                    className="w-full"
                                    onClick={() => setOpenMobile(false)}
                                >
                                    <SidebarMenuButton
                                        isActive={isActive}
                                        tooltip={item.label}
                                        className={`w-full flex items-center gap-3 px-3 py-5 text-sm transition-all rounded-xl cursor-pointer ${
                                            isActive
                                                ? "bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 font-bold border-r-4 border-emerald-600 shadow-xs text-xl uppercase"
                                                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 font-medium"
                                        }`}
                                    >
                                        <Icon className={`h-5 w-5 shrink-0 ${isActive ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"}`} />
                                        <span>{item.label}</span>
                                    </SidebarMenuButton>
                                </Link>
                            </SidebarMenuItem>
                        )
                    })}
                </SidebarMenu>
            </SidebarContent>

            {/* Direct Profile Info & Signout Button */}
            <SidebarFooter className="border-t border-slate-200 dark:border-slate-800 p-2">
                <div className="flex items-center justify-between w-full gap-2 p-1.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800 group-data-[collapsible=icon]:border-none group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:justify-center">
                    
                    {/* User Info & Avatar Initials */}
                    <div className="flex items-center gap-2.5 min-w-0 group-data-[collapsible=icon]:hidden">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold text-xs shrink-0 shadow-xs">
                            {initials}
                        </div>
                        <div className="grid flex-1 text-left text-xs leading-tight truncate">
                            <span className="truncate font-bold text-slate-900 dark:text-white">
                                {roleLabel}
                            </span>
                            <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {userEmail || (role === 'owner' ? 'owner@gym.com' : 'trainer@gym.com')}
                            </span>
                        </div>
                    </div>

                    {/* Signout Button */}
                    <LogoutButton isIconOnly />
                </div>
            </SidebarFooter>

            <SidebarRail />
        </Sidebar>
    )
}