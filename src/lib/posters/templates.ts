import type { PosterMotifId } from './motifs'

export type PosterAspectRatio = '9:16' | '1:1' | '4:5'
export type PosterMode = 'wish' | 'offer'

export type PosterFormatConfig = {
    id: PosterAspectRatio
    label: string
    subtitle: string
    width: number
    height: number
}

export type FestivalTemplate = {
    id: string
    name: string
    occasion: string
    motif: PosterMotifId
    defaultHeadline: string
    defaultSubtext: string
    defaultBadge: string
    accentHex: string
    secondaryHex: string
    gradientStops: [string, string, string]
    backgroundImageUrl?: string
}

export const POSTER_FORMATS: PosterFormatConfig[] = [
    { id: '9:16', label: 'Story / Status', subtitle: '1080×1920', width: 1080, height: 1920 },
    { id: '1:1', label: 'Square Post', subtitle: '1080×1080', width: 1080, height: 1080 },
    { id: '4:5', label: 'Portrait Feed', subtitle: '1080×1350', width: 1080, height: 1350 },
]

export const FESTIVAL_TEMPLATES: FestivalTemplate[] = [
    {
        id: 'new-year',
        name: 'New Year',
        occasion: 'New Year',
        motif: 'rings-beams',
        defaultHeadline: 'Happy New Year 2027',
        defaultSubtext: 'May this year bring strength, discipline, and peak fitness.',
        defaultBadge: 'NEW YEAR SPECIAL',
        accentHex: '#F59E0B',
        secondaryHex: '#FDE68A',
        gradientStops: ['#090D16', '#171E2E', '#2A1D0B'],
    },
    {
        id: 'festive-glow',
        name: 'Custom Festival',
        occasion: 'Custom Occasion',
        motif: 'mandala-gold',
        defaultHeadline: 'Festive Greetings',
        defaultSubtext: 'Wishing you and your family health, joy, and energy.',
        defaultBadge: 'FESTIVE OFFER',
        accentHex: '#F97316',
        secondaryHex: '#FFEDD5',
        gradientStops: ['#120B07', '#2B160B', '#4A1D0A'],
    },
    {
        id: 'holi',
        name: 'Holi',
        occasion: 'Festival of Colors',
        motif: 'gulal',
        defaultHeadline: 'Happy Holi',
        defaultSubtext: 'Celebrate with vibrant colors, good health, and high energy.',
        defaultBadge: 'HOLI PASS',
        accentHex: '#EC4899',
        secondaryHex: '#FCE7F3',
        gradientStops: ['#140818', '#2C1036', '#122938'],
    },
    {
        id: 'diwali',
        name: 'Diwali',
        occasion: 'Festival of Lights',
        motif: 'diya-sparks',
        defaultHeadline: 'Happy Diwali',
        defaultSubtext: 'May light, prosperity, and strength fill your home all year.',
        defaultBadge: 'DIWALI OFFER',
        accentHex: '#FBBF24',
        secondaryHex: '#FEF3C7',
        gradientStops: ['#140C05', '#331A06', '#4D2207'],
    },
    {
        id: 'dussehra',
        name: 'Dussehra',
        occasion: 'Vijayadashami',
        motif: 'arch-bow',
        defaultHeadline: 'Happy Dussehra',
        defaultSubtext: 'Victory of discipline, courage, and consistency.',
        defaultBadge: 'FESTIVE DEAL',
        accentHex: '#F97316',
        secondaryHex: '#FFEDD5',
        gradientStops: ['#170907', '#35120C', '#4E190E'],
    },
    {
        id: 'rakhi',
        name: 'Raksha Bandhan',
        occasion: 'Rakhi',
        motif: 'thread-weave',
        defaultHeadline: 'Happy Raksha Bandhan',
        defaultSubtext: 'Celebrating bonds of care, protection, and wellness.',
        defaultBadge: 'DUO OFFER',
        accentHex: '#FB7185',
        secondaryHex: '#FFE4E6',
        gradientStops: ['#1A0911', '#381222', '#26142E'],
    },
    {
        id: 'sankranti',
        name: 'Sankranti',
        occasion: 'Makar Sankranti',
        motif: 'kites',
        defaultHeadline: 'Happy Makar Sankranti',
        defaultSubtext: 'Soar higher with fresh goals and unstoppable momentum.',
        defaultBadge: 'SEASON PASS',
        accentHex: '#38BDF8',
        secondaryHex: '#FEF08A',
        gradientStops: ['#081322', '#102642', '#1B2A4A'],
    },
    {
        id: 'republic-day',
        name: 'Republic/Independence Day',
        occasion: '26 January / 15 August',
        motif: 'tiranga',
        defaultHeadline: 'Happy Republic/Independence Day',
        defaultSubtext: 'Stay strong, stay fit, and celebrate freedom with discipline.',
        defaultBadge: 'SPECIAL PASS',
        accentHex: '#FF671F',
        secondaryHex: '#FFFFFF',
        gradientStops: ['#FF671F', '#FFFFFF', '#046A38'],
    },
    {
        id: 'gym-sale',
        name: 'Gym Sale',
        occasion: 'Offer / Rate Update',
        motif: 'rings-beams',
        defaultHeadline: 'New Season. New Rates.',
        defaultSubtext: 'Upgrade your membership, cardio, or personal training today.',
        defaultBadge: 'LIMITED TIME',
        accentHex: '#EF4444',
        secondaryHex: '#FCA5A5',
        gradientStops: ['#0A0A0C', '#1D0E12', '#351016'],
    },
]