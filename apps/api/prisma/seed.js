import { PrismaClient } from '@prisma/client';
import { INDIAN_STARTUPS_SEED, VERIFIED_DATE } from './data/indianStartups.js';
export async function seedStartupDatabase(prisma) {
    let startupsUpserted = 0;
    let foundersUpserted = 0;
    let contactsUpserted = 0;
    for (const s of INDIAN_STARTUPS_SEED) {
        const startup = await prisma.startup.upsert({
            where: { slug: s.slug },
            update: {
                name: s.name,
                domain: s.domain,
                websiteUrl: s.websiteUrl,
                tagline: s.tagline,
                description: s.description,
                sector: s.sector,
                subSectors: s.subSectors,
                stage: s.stage,
                fundingInfo: s.fundingInfo ?? null,
                hqCity: s.hqCity,
                indiaPresence: s.indiaPresence,
                foundedYear: s.foundedYear ?? null,
                teamSizeRange: s.teamSizeRange ?? null,
                techStack: s.techStack,
                hiringRoles: s.hiringRoles,
                careersUrl: s.careersUrl ?? null,
                linkedinUrl: s.linkedinUrl ?? null,
                whyWorkHere: s.whyWorkHere,
                sourceUrl: s.sourceUrl,
                sourceUrls: s.sourceUrls,
                capturedAt: VERIFIED_DATE,
                lastVerifiedAt: VERIFIED_DATE,
                confidence: s.confidence,
            },
            create: {
                name: s.name,
                slug: s.slug,
                domain: s.domain,
                websiteUrl: s.websiteUrl,
                tagline: s.tagline,
                description: s.description,
                sector: s.sector,
                subSectors: s.subSectors,
                stage: s.stage,
                fundingInfo: s.fundingInfo ?? null,
                hqCity: s.hqCity,
                indiaPresence: s.indiaPresence,
                foundedYear: s.foundedYear ?? null,
                teamSizeRange: s.teamSizeRange ?? null,
                techStack: s.techStack,
                hiringRoles: s.hiringRoles,
                careersUrl: s.careersUrl ?? null,
                linkedinUrl: s.linkedinUrl ?? null,
                whyWorkHere: s.whyWorkHere,
                sourceUrl: s.sourceUrl,
                sourceUrls: s.sourceUrls,
                capturedAt: VERIFIED_DATE,
                lastVerifiedAt: VERIFIED_DATE,
                confidence: s.confidence,
            },
        });
        startupsUpserted++;
        for (const f of s.founders) {
            const founder = await prisma.founder.upsert({
                where: {
                    startupId_fullName: {
                        startupId: startup.id,
                        fullName: f.fullName,
                    },
                },
                update: {
                    firstName: f.firstName,
                    lastName: f.lastName,
                    roleTitle: f.roleTitle,
                    bioSummary: f.bioSummary,
                    educationSummary: f.educationSummary ?? null,
                    almaMaters: f.almaMaters,
                    priorCompanies: f.priorCompanies,
                    expertiseTags: f.expertiseTags,
                    linkedinUrl: f.linkedinUrl ?? null,
                    xUrl: f.xUrl ?? null,
                    githubUrl: f.githubUrl ?? null,
                    personalSiteUrl: f.personalSiteUrl ?? null,
                    confidence: f.confidence,
                },
                create: {
                    startupId: startup.id,
                    firstName: f.firstName,
                    lastName: f.lastName,
                    fullName: f.fullName,
                    roleTitle: f.roleTitle,
                    bioSummary: f.bioSummary,
                    educationSummary: f.educationSummary ?? null,
                    almaMaters: f.almaMaters,
                    priorCompanies: f.priorCompanies,
                    expertiseTags: f.expertiseTags,
                    linkedinUrl: f.linkedinUrl ?? null,
                    xUrl: f.xUrl ?? null,
                    githubUrl: f.githubUrl ?? null,
                    personalSiteUrl: f.personalSiteUrl ?? null,
                    confidence: f.confidence,
                },
            });
            foundersUpserted++;
            for (const exp of f.experiences) {
                await prisma.founderExperience.upsert({
                    where: {
                        founderId_organization_title: {
                            founderId: founder.id,
                            organization: exp.organization,
                            title: exp.title,
                        },
                    },
                    update: {
                        startYear: exp.startYear ?? null,
                        endYear: exp.endYear ?? null,
                        isCurrent: exp.isCurrent,
                        highlights: exp.highlights ?? null,
                        confidence: exp.confidence,
                        sourceUrl: exp.sourceUrl ?? null,
                    },
                    create: {
                        founderId: founder.id,
                        organization: exp.organization,
                        title: exp.title,
                        startYear: exp.startYear ?? null,
                        endYear: exp.endYear ?? null,
                        isCurrent: exp.isCurrent,
                        highlights: exp.highlights ?? null,
                        confidence: exp.confidence,
                        sourceUrl: exp.sourceUrl ?? null,
                    },
                });
            }
            for (const src of f.sources) {
                await prisma.founderSource.upsert({
                    where: {
                        founderId_url: {
                            founderId: founder.id,
                            url: src.url,
                        },
                    },
                    update: {
                        sourceType: src.sourceType,
                        label: src.label,
                        capturedAt: VERIFIED_DATE,
                        notes: src.notes ?? null,
                    },
                    create: {
                        founderId: founder.id,
                        sourceType: src.sourceType,
                        label: src.label,
                        url: src.url,
                        capturedAt: VERIFIED_DATE,
                        notes: src.notes ?? null,
                    },
                });
            }
            // Idempotent primary contact upsert without overwriting existing verification history
            const existingPrimary = await prisma.founderContact.findFirst({
                where: { founderId: founder.id, isPrimary: true },
            });
            if (!existingPrimary) {
                await prisma.founderContact.create({
                    data: {
                        founderId: founder.id,
                        domain: f.contact.domain,
                        email: f.contact.email,
                        patternUsed: f.contact.patternUsed ?? null,
                        discoveryMethod: f.contact.discoveryMethod,
                        isPubliclyListed: f.contact.isPubliclyListed,
                        sourceUrl: f.contact.sourceUrl ?? null,
                        confidence: f.contact.confidence,
                        emailConfidence: f.contact.emailConfidence,
                        verificationStatus: f.contact.verificationStatus,
                        isPrimary: true,
                    },
                });
            }
            else if (existingPrimary.verificationStatus === 'UNCHECKED' || existingPrimary.verificationStatus === 'PATTERN_INFERRED' || existingPrimary.verificationStatus === 'UNKNOWN') {
                await prisma.founderContact.update({
                    where: { id: existingPrimary.id },
                    data: {
                        domain: f.contact.domain,
                        email: f.contact.email,
                        patternUsed: f.contact.patternUsed ?? null,
                        discoveryMethod: f.contact.discoveryMethod,
                        isPubliclyListed: f.contact.isPubliclyListed,
                        sourceUrl: f.contact.sourceUrl ?? null,
                        confidence: f.contact.confidence,
                        emailConfidence: f.contact.emailConfidence,
                        verificationStatus: f.contact.verificationStatus,
                    },
                });
            }
            contactsUpserted++;
        }
    }
    return { startupsUpserted, foundersUpserted, contactsUpserted };
}
// Run directly when executed via `tsx prisma/seed.ts`
const isDirectExecution = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirectExecution) {
    const prisma = new PrismaClient();
    seedStartupDatabase(prisma)
        .then(async (summary) => {
        console.log('Seed completed idempotently:', summary);
        await prisma.$disconnect();
    })
        .catch(async (err) => {
        console.error('Seed failed:', err);
        await prisma.$disconnect();
        process.exit(1);
    });
}
