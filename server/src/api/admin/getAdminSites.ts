import { count, eq } from "drizzle-orm";
import { FastifyReply, FastifyRequest } from "fastify";
import { DateTime } from "luxon";
import { clickhouse } from "../../db/clickhouse/clickhouse.js";
import { db } from "../../db/postgres/postgres.js";
import { goals, funnels, member, user } from "../../db/postgres/schema.js";
import { IS_CLOUD } from "../../lib/const.js";
import { getOrganizationSubscriptions } from "../../services/admin/subscriptionService.js";

interface EventCountResult {
  site_id: string | number;
  total_events: string | number;
}

interface SelfHostedEventCountResult {
  site_id: string | number;
  events_24h: string | number;
  events_30d: string | number;
}

export async function getAdminSites(request: FastifyRequest, reply: FastifyReply) {
  // Get all sites (including organizationId for owner lookup)
  const sitesData = await db.query.sites.findMany({
    orderBy: (sites, { desc }) => [desc(sites.createdAt)],
  });

  // Get organization owners and their emails
  const orgOwners = await db
    .select({
      organizationId: member.organizationId,
      userId: member.userId,
      email: user.email,
    })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.role, "owner"));

  // Create map of organization IDs to owner emails
  const orgOwnerMap = new Map();
  for (const owner of orgOwners) {
    orgOwnerMap.set(owner.organizationId, owner.email);
  }

  // Get organizations and their subscription data
  const organizationsData = await db.query.organization.findMany();
  const orgSubscriptionMap = await getOrganizationSubscriptions(organizationsData, false);

  // Get event counts for the past 24 hours and 30 days from Clickhouse
  // Bounds are rendered and parsed in UTC so neither Node's nor ClickHouse's
  // timezone shifts the window.
  const now = DateTime.utc();
  const yesterday = now.minus({ hours: 24 });
  const thirtyDaysAgo = now.minus({ days: 30 });
  const nowUtc = now.toFormat("yyyy-MM-dd HH:mm:ss");
  const yesterdayUtc = yesterday.toFormat("yyyy-MM-dd HH:mm:ss");
  const thirtyDaysAgoUtc = thirtyDaysAgo.toFormat("yyyy-MM-dd HH:mm:ss");

  // Create maps of site IDs to event counts
  const siteEventMap24h = new Map<number, number>();
  const siteEventMap30d = new Map<number, number>();

  if (IS_CLOUD) {
    // Get 24h event counts
    const eventCounts24hResult = await clickhouse.query({
      query: `
      SELECT 
        site_id,
        sum(event_count) as total_events
      FROM 
        hourly_events_by_site_mv_target
      WHERE 
        event_hour >= toDateTime('${yesterdayUtc}', 'UTC') AND
        event_hour <= toDateTime('${nowUtc}', 'UTC')
      GROUP BY 
        site_id
    `,
      format: "JSONEachRow",
    });

    // Get 30d event counts
    const eventCounts30dResult = await clickhouse.query({
      query: `
      SELECT 
        site_id,
        sum(event_count) as total_events
      FROM 
        hourly_events_by_site_mv_target
      WHERE 
        event_hour >= toDateTime('${thirtyDaysAgoUtc}', 'UTC') AND
        event_hour <= toDateTime('${nowUtc}', 'UTC')
      GROUP BY 
        site_id
    `,
      format: "JSONEachRow",
    });

    const rawEventCounts24h = await eventCounts24hResult.json();
    const rawEventCounts30d = await eventCounts30dResult.json();

    // Type assertion for the events data
    const eventCounts24h = rawEventCounts24h as EventCountResult[];
    const eventCounts30d = rawEventCounts30d as EventCountResult[];

    for (const event of eventCounts24h) {
      siteEventMap24h.set(Number(event.site_id), Number(event.total_events));
    }

    for (const event of eventCounts30d) {
      siteEventMap30d.set(Number(event.site_id), Number(event.total_events));
    }
  } else {
    // Self-hosted installs do not run initializeCloudTables(), so
    // hourly_events_by_site_mv_target does not exist. Aggregate both windows in
    // one scan over events instead.
    const eventCountsResult = await clickhouse.query({
      query: `
      SELECT
        site_id,
        countIf(timestamp >= toDateTime('${yesterdayUtc}', 'UTC')) as events_24h,
        count() as events_30d
      FROM
        events
      WHERE
        timestamp >= toDateTime('${thirtyDaysAgoUtc}', 'UTC') AND
        timestamp <= toDateTime('${nowUtc}', 'UTC')
      GROUP BY
        site_id
    `,
      format: "JSONEachRow",
    });

    const eventCounts = (await eventCountsResult.json()) as SelfHostedEventCountResult[];

    for (const event of eventCounts) {
      const siteId = Number(event.site_id);
      siteEventMap24h.set(siteId, Number(event.events_24h));
      siteEventMap30d.set(siteId, Number(event.events_30d));
    }
  }

  // Get goal and funnel counts per site
  const goalCounts = await db.select({ siteId: goals.siteId, count: count() }).from(goals).groupBy(goals.siteId);

  const funnelCounts = await db
    .select({ siteId: funnels.siteId, count: count() })
    .from(funnels)
    .groupBy(funnels.siteId);

  const siteGoalCountMap = new Map<number, number>();
  for (const row of goalCounts) {
    siteGoalCountMap.set(row.siteId, row.count);
  }

  const siteFunnelCountMap = new Map<number, number>();
  for (const row of funnelCounts) {
    if (row.siteId != null) {
      siteFunnelCountMap.set(row.siteId, row.count);
    }
  }

  // Combine all data
  const enrichedSites = sitesData.map(site => {
    const subscription = site.organizationId
      ? orgSubscriptionMap.get(site.organizationId)
      : { planName: "free", status: "free" };

    return {
      siteId: site.siteId,
      name: site.name,
      type: site.type || "web",
      domain: site.domain || "",
      organizationId: site.organizationId,
      createdAt: site.createdAt,
      public: site.public,
      eventsLast24Hours: siteEventMap24h.get(site.siteId) || 0,
      eventsLast30Days: siteEventMap30d.get(site.siteId) || 0,
      goalsCount: siteGoalCountMap.get(site.siteId) || 0,
      funnelsCount: siteFunnelCountMap.get(site.siteId) || 0,
      sessionReplay: site.sessionReplay ?? false,
      organizationOwnerEmail: site.organizationId ? orgOwnerMap.get(site.organizationId) : null,
      subscription: {
        planName: subscription?.planName || "free",
        status: subscription?.status || "free",
      },
    };
  });

  return reply.status(200).send(enrichedSites);
}
