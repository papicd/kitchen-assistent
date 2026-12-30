"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "../components/Avatar";
import { Icon, type IconName } from "../components/Icon";
import { PageSpinner } from "../components/PageSpinner";
import { getActivityFeed, getRecipesPage } from "../lib/api";
import { ActivityFeedItem, RecipeListItem } from "../lib/types";
import { useTranslation } from "../lib/useTranslation";
import { useAuth } from "../lib/auth";
import styles from "./page.module.scss";
import dashboard from "./home-dashboard.module.scss";

type HomeFeature = {
  href: string;
  icon: IconName;
  title: string;
  description: string;
};

export default function Home() {
  const { t } = useTranslation();
  const { isLoggedIn, authLoading, token, user } = useAuth();
  const [feedData, setFeedData] = useState<{ token: string; items: ActivityFeedItem[] } | null>(null);
  const [featured, setFeatured] = useState<RecipeListItem | null>();
  const [featuredError, setFeaturedError] = useState(false);

  useEffect(() => {
    let active = true;
    getRecipesPage({ limit: 12, sort: "rating" })
      .then(({ items }) => {
        if (active) setFeatured(items.find((item) => item.media?.some((media) => media.type === "image" && media.url)) ?? items[0] ?? null);
      })
      .catch(() => {
        if (active) setFeaturedError(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!token || !isLoggedIn) {
      return;
    }

    let active = true;
    getActivityFeed(token)
      .then((items) => {
        if (active) {
          setFeedData({ token, items: items.slice(0, 6) });
        }
      })
      .catch(() => {
        if (active) {
          setFeedData({ token, items: [] });
        }
      });

    return () => {
      active = false;
    };
  }, [isLoggedIn, token]);

  const feedItems = feedData?.token === token ? feedData.items : null;

  const features: HomeFeature[] = [
    {
      href: "/find",
      icon: "search",
      title: t("ingredientsTitle"),
      description: t("ingredientsDescription"),
    },
    {
      href: isLoggedIn ? "/meal-planner" : "/login",
      icon: "calendar",
      title: t("mealPlanner"),
      description: t("dashboardPlannerDescription"),
    },
    {
      href: isLoggedIn ? "/collections" : "/login",
      icon: "folder",
      title: t("collections"),
      description: t("dashboardCollectionsDescription"),
    },
    {
      href: "/recipes",
      icon: "book",
      title: t("recipes"),
      description: t("dashboardRecipesDescription"),
    },
  ];

  const featuredLoading = featured === undefined && !featuredError;
  const photo = featured?.media?.find((item) => item.type === "image" && item.url)?.url;

  return (
    <main className={styles.page}>
      <header className={dashboard.welcome}>
        <div>
          <h1>{user?.firstName ? t("dashboardWelcomeName", { name: user.firstName }) : t("dashboardWelcome")}</h1>
          <p>{t("dashboardWelcomeSubtitle")}</p>
        </div>
        <Link href="/recipes" className={dashboard.searchLink}>
          <Icon name="search" size={18} />
          {t("dashboardSearch")}
        </Link>
      </header>

      <section className={dashboard.featured} aria-label={t("dashboardFeatured")}>
        {photo ? (
          /* Recipe images can come from different user-provided hosts. */
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={dashboard.featuredImage}
            src={photo}
            alt=""
            onError={(event) => { event.currentTarget.hidden = true; }}
          />
        ) : null}
        {featuredLoading ? (
          <PageSpinner label={t("loadingRecipes")} size="lg" />
        ) : (
          <div className={dashboard.featuredContent}>
            <span className={dashboard.featuredLabel}>{t("dashboardFeatured")}</span>
            <h2>{featured?.title ?? t("homeSubtitle")}</h2>
            {featured ? (
              <div className={dashboard.recipeMeta}>
                {featured.ratingsCount > 0 ? <span>★ {featured.averageRating.toFixed(1)} ({featured.ratingsCount})</span> : null}
                {featured.preparationTime ? <span><Icon name="clock" size={15} /> {featured.preparationTime}</span> : null}
              </div>
            ) : <p>{featuredError ? t("recipesUnavailable") : t("homeHeroDescription")}</p>}
            <Link href={featured ? `/recipes/${featured.id}` : "/recipes"} className={dashboard.featuredLink}>
              {featured ? t("dashboardViewRecipe") : t("homeFeature1")}
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        )}
      </section>

      <section className={dashboard.shortcuts} aria-label={t("homeExploreTitle")}>
        <div className={dashboard.shortcutGrid}>
          {features.map((feature) => (
            <Link href={feature.href} className={dashboard.shortcut} key={feature.title}>
              <Icon name={feature.icon} size={27} />
              <h2>{feature.title}</h2>
              <p>{feature.description}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.homeFeedSection} aria-labelledby="activity-title">
        <header className={styles.sectionHeader}>
          <div>
            <span>{t("homeFeedEyebrow")}</span>
            <h2 id="activity-title">{t("homeFeedTitle")}</h2>
          </div>
        </header>

        {!authLoading && !isLoggedIn ? (
          <article className={styles.homeFeedEmpty}>
            <p>{t("homeFollowPrompt")}</p>
            <Link href="/login">{t("login")}</Link>
          </article>
        ) : null}

        {authLoading || (isLoggedIn && feedItems === null) ? (
          <article className={styles.homeFeedEmpty}>
            <PageSpinner />
          </article>
        ) : null}

        {isLoggedIn && feedItems !== null && feedItems.length === 0 ? (
          <article className={styles.homeFeedEmpty}>
            <p>{t("emptyActivityFeed")}</p>
            <Link href="/recipes">{t("recipes")}</Link>
          </article>
        ) : null}

        {isLoggedIn && feedItems !== null && feedItems.length > 0 ? (
          <div className={styles.homeFeedList}>
            {feedItems.map((item) => (
              <article key={item.id} className={styles.homeFeedCard}>
                <div className={styles.homeFeedMeta}>
                  <Avatar
                    name={item.actor.username}
                    avatarUrl={item.actor.avatarUrl}
                    className={styles.homeFeedAvatar}
                  />
                  <div>
                    <strong>
                      {item.type === "recipe_created"
                        ? t("feedRecipeCreated", { username: item.actor.username })
                        : item.type === "recipe_rated"
                          ? t("feedRecipeRated", {
                              username: item.actor.username,
                              rating: item.ratingValue ?? "-",
                            })
                          : t("feedRecipeCommented", { username: item.actor.username })}
                    </strong>
                    <p>
                      <Link href={`/recipes/${item.recipe.id}`}>{item.recipe.title}</Link>
                    </p>
                    <p>{new Date(item.createdAt).toLocaleString()}</p>
                  </div>
                </div>
                <Link href={`/profile/${item.actor.id}`}>{t("viewUserProfile")}</Link>
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </main>
  );
}
