#!/usr/bin/env python3
"""
BUILDS EVERY FILE IN Data/

Downloads the public datasets, keeps only the 19 counties on this map, and
writes one GeoJSON file per map layer.

    python3 scripts/build_data.py            (uses downloads already in scripts/cache)
    python3 scripts/build_data.py --refresh  (downloads everything again)

Needs: geopandas (pip install geopandas).

Two inputs are not downloaded, because they come from your other projects:
    ~/Downloads/DPS_Leaflet/Data/CDPHE_Health_Facilities.geojson       hospitals
    ~/Downloads/Gateway2Work-Resource-Navigation-Map/Data/*.geojson    workforce, treatment, colleges
"""
import csv, datetime as dt, io, json, re, sys, urllib.parse, urllib.request, zipfile
from collections import Counter, defaultdict
from pathlib import Path

import geopandas as gpd
import pandas as pd
from shapely import wkt
from shapely.geometry import LineString, MultiLineString, MultiPoint, Point, shape
from shapely.ops import nearest_points, polylabel, unary_union

ROOT = Path(__file__).resolve().parent.parent
OUT, CACHE = ROOT / "Data", ROOT / "scripts" / "cache"
CACHE.mkdir(exist_ok=True)
DPS = Path.home() / "Downloads/DPS_Leaflet/Data"
G2W = Path.home() / "Downloads/Gateway2Work-Resource-Navigation-Map/Data"

REGIONS = {
    "San Luis Valley": ["Alamosa", "Conejos", "Costilla", "Mineral", "Rio Grande", "Saguache"],
    "Southeast Colorado": ["Baca", "Bent", "Crowley", "Kiowa", "Otero", "Prowers"],
    "Metro Denver": ["Adams", "Arapahoe", "Boulder", "Broomfield", "Denver", "Douglas", "Jefferson"],
}
REGION_OF = {c: r for r, cs in REGIONS.items() for c in cs}

TRILLIUM = "https://data.trilliumtransit.com/gtfs/{0}-co-us/{0}-co-us{1}.zip"
NCES = "https://nces.ed.gov/opengis/rest/services/K12_School_Locations/"
URLS = {
    "svi.csv": "https://svi.cdc.gov/Documents/Data/2022/csv/states/Colorado.csv",
    "tracts.zip": "https://www2.census.gov/geo/tiger/GENZ2022/shp/cb_2022_08_tract_500k.zip",
    "counties.zip": "https://www2.census.gov/geo/tiger/GENZ2022/shp/cb_2022_us_county_500k.zip",
    "roads.zip": "https://www2.census.gov/geo/tiger/TIGER2022/PRISECROADS/tl_2022_08_prisecroads.zip",
    "public_schools.json": NCES + "EDGE_ADMINDATA_PUBLICSCH_2425/MapServer/1/query?" + urllib.parse.urlencode(
        {"where": "LSTATE='CO'", "outFields": "*", "outSR": 4326, "f": "geojson"}),
    "private_schools.json": NCES + "EDGE_GEOCODE_PRIVATESCH_2324/MapServer/0/query?" + urllib.parse.urlencode(
        {"where": "STATE='CO'", "outFields": "*", "outSR": 4326, "f": "geojson"}),
    "gtfs_rtd.zip": "https://www.rtd-denver.com/files/gtfs/google_transit.zip",
    "gtfs_rtdflex.zip": "https://www.rtd-denver.com/files/gtfs/google_transit_flex.zip",
    "gtfs_bustang.zip": "https://www.rtd-denver.com/files/gtfs/bustang-co-us.zip",
    "gtfs_outrider.zip": TRILLIUM.format("outrider", ""),
    "gtfs_golden.zip": TRILLIUM.format("cityofgolden", ""),
    "gtfs_cu.zip": TRILLIUM.format("universitycoloradoboulder", ""),
    "gtfs_via.zip": "https://passio3.com/viaboulder/passioTransit/gtfs/google_transit.zip",
    "gtfs_freedom.zip": "https://www.tslvfc.org/gtfs.zip",
    **{f"gtfs_{x}.zip": TRILLIUM.format(x, "--flex-v2") for x in
       ["bacacounty", "bentcounty", "kiowacounty", "lajunta", "prowerscounty",
        "adamscounty", "broomfield", "lakewoodrides", "omnibus"]},
}


# ---------------------------------------------------------------- helpers ---

def download():
    for name, url in URLS.items():
        path = CACHE / name
        if path.exists() and "--refresh" not in sys.argv:
            continue
        print("downloading", name)
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (map data script)"})
        with urllib.request.urlopen(request, timeout=180) as r:
            path.write_bytes(r.read())


def save(gdf, name, digits=5):
    """Writes a GeoJSON file with rounded coordinates and without empty values."""
    def trim(c):
        if isinstance(c[0], (list, tuple)):
            return [trim(x) for x in c]
        return [round(c[0], digits), round(c[1], digits), *(round(z, 2) for z in c[2:])]   # c[2] = lane, rail only
    features = []
    for f in json.loads(gdf.to_json())["features"]:
        f["geometry"]["coordinates"] = trim(f["geometry"]["coordinates"])
        features.append({"type": "Feature", "geometry": f["geometry"],
                         "properties": {k: v for k, v in f["properties"].items() if v not in (None, "")}})
    path = OUT / name
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features},
                               ensure_ascii=False, separators=(",", ":")))
    where = dict(Counter(f["properties"].get("region", "-") for f in features))
    print(f"{name:34}{len(features):6}  {path.stat().st_size / 1e6:5.2f} MB  {where}")


def locate(gdf):
    """Keeps points inside the 19 counties; adds county and region from the county boundaries."""
    gdf = gdf.drop(columns=[c for c in ("county", "region") if c in gdf]).to_crs(4326)
    return gdf.sjoin(COUNTIES[["county", "region", "geometry"]], predicate="within").drop(columns="index_right")


def points(rows):
    """rows: list of (lon, lat, properties)"""
    return gpd.GeoDataFrame([r[2] for r in rows], crs=4326,
                            geometry=gpd.points_from_xy([r[0] for r in rows], [r[1] for r in rows]))


def title(text):
    small = {"Of", "And", "The", "At", "For", "In"}
    words = [w if any(ch.isdigit() for ch in w) and not w[0].isdigit() else w.capitalize() for w in str(text).split()]
    return " ".join(w.lower() if i and w in small else w for i, w in enumerate(words)).replace("Us Highway", "US Highway")


# ----------------------------------------------------- counties and tracts ---

def build_counties():
    c = gpd.read_file(CACHE / "counties.zip").to_crs(4326)
    c = c[(c.STATEFP == "08") & c.NAME.isin(REGION_OF)].rename(columns={"NAME": "county"})
    c["region"] = c.county.map(REGION_OF)
    assert len(c) == 19
    return c[["county", "region", "geometry"]].reset_index(drop=True)


SVI_FIELDS = ["E_TOTPOP", "E_HH", "E_NOVEH", "EP_POV150", "EP_UNEMP", "EP_HBURD", "EP_NOHSDP", "EP_UNINSUR", "EP_AGE65", "EP_AGE17",
              "EP_DISABL", "EP_SNGPNT", "EP_LIMENG", "EP_MINRTY", "EP_MUNIT", "EP_MOBILE", "EP_CROWD", "EP_NOVEH", "EP_GROUPQ"]


def build_tracts(stops, zones, routes):
    svi = pd.read_csv(CACHE / "svi.csv", dtype={"FIPS": str}, encoding="utf-8-sig")
    svi["GEOID"] = svi.FIPS.str.zfill(11)
    t = gpd.read_file(CACHE / "tracts.zip").to_crs(4326)
    fips = {x: n for x, n in zip(t.COUNTYFP, t.NAMELSADCO.str.replace(" County", "")) if n in REGION_OF}
    t = t[t.COUNTYFP.isin(fips)].copy()
    t["county"] = t.COUNTYFP.map(fips)
    t["region"] = t.county.map(REGION_OF)
    t["tract_name"] = t.NAMELSAD
    merged = t.merge(svi[["GEOID", "RPL_THEMES"] + SVI_FIELDS], on="GEOID", how="left", validate="1:1")
    expected = svi[svi.COUNTY.str.replace(" County", "").isin(REGION_OF)]
    assert set(expected.GEOID) == set(merged.GEOID), set(expected.GEOID) ^ set(merged.GEOID)
    merged = merged.rename(columns={"RPL_THEMES": "SVI"})
    for c in ["SVI"] + SVI_FIELDS:                       # CDC writes -999 for "no data"
        merged[c] = merged[c].where(merged[c] != -999)

    # Rank of each tract by SVI, 1 = most vulnerable (tied scores share a rank)
    def ranks(groups):
        order = groups.rank(ascending=False, method="min")
        return [f"{r:,.0f} of {n:,.0f}" if r == r else None for r, n in zip(order, groups.transform("count"))]
    merged["RANK_REGION"] = ranks(merged.groupby("region").SVI)
    merged["RANK_ALL"] = ranks(merged.groupby(lambda _: 0).SVI)

    # Transit near each tract: stops inside it, and on-demand services whose
    # zone covers a tenth of it or includes a whole separate pickup area (rural
    # zones are often just the towns). "part of tract" is added when the zone
    # covers less than 90% of the tract.
    def serves(zone, tract):
        pieces = getattr(zone, "geoms", [zone])
        return (zone.intersection(tract).area > 0.1 * tract.area
                or any(p.intersection(tract).area > 0.9 * p.area for p in pieces if p.area > 1e5))

    def describe(z, tract):
        notes = [z.phone] if z.phone else []
        if z.geometry.intersection(tract).area < 0.9 * tract.area:
            notes.append("part of tract")
        return z.service + (f" ({', '.join(notes)})" if notes else "")

    merged["STOPS"] = merged.GEOID.map(stops.sjoin(merged[["GEOID", "geometry"]], predicate="within").groupby("GEOID").size()).fillna(0).astype(int)
    flat, zflat = merged.to_crs(26913), zones[zones.geom_type != "MultiLineString"].to_crs(26913)
    zflat = zflat[zflat.geom_type != "LineString"]
    merged["ONDEMAND"] = ["; ".join(describe(z, g) for z in zflat.itertuples() if serves(z.geometry, g)) for g in flat.geometry]
    # Mountain Valley Transit is drawn as a line, so add it to the tracts it crosses
    for z in zones[zones.geom_type.isin(["LineString", "MultiLineString"])].to_crs(26913).itertuples():
        for i, tract in flat.geometry.items():
            if z.geometry.intersection(tract).length > 1000:
                note = f"{z.service} ({z.phone}, part of tract)"
                merged.loc[i, "ONDEMAND"] = "; ".join(filter(None, [merged.loc[i, "ONDEMAND"], note]))

    # Best scheduled service within a quarter mile (400 m) of the tract: the weekday
    # trips, both directions together, of the busiest single route stopping there.
    # 120 trips is about every 15 minutes all day and 30 is about hourly.
    # js/config.js uses the same cut points (SERVICE_LEVELS).
    trips = {(x.agency, x.route.split(" · ")[0]): (x.weekday_trips, x.route) for x in routes.itertuples()}
    near = stops.to_crs(26913).sjoin(gpd.GeoDataFrame(merged[["GEOID"]], geometry=flat.geometry.buffer(400), crs=26913), predicate="within")
    best = {}
    for x in near.itertuples():
        for name in x.routes.split(", "):
            best[x.GEOID] = max(best.get(x.GEOID, (0, "")), trips.get((x.agency, name), (0, "")))
    merged["BEST_TRIPS"] = [best.get(i, (0, ""))[0] for i in merged.GEOID]
    merged["BEST_ROUTE"] = [best.get(i, (0, ""))[1] for i in merged.GEOID]
    merged["SERVICE"] = ["Frequent" if n >= 120 else "Regular" if n >= 30 else "Limited" if n > 0 else "On-demand only" if d else "None"
                         for n, d in zip(merged.BEST_TRIPS, merged.ONDEMAND)]
    return merged[["GEOID", "tract_name", "county", "region", "SVI", "RANK_REGION", "RANK_ALL"] + SVI_FIELDS + ["STOPS", "ONDEMAND", "SERVICE", "BEST_TRIPS", "BEST_ROUTE", "geometry"]]


# ---------------------------------------------------------------- transit ---

class Feed:
    def __init__(self, name):
        self.zip = zipfile.ZipFile(CACHE / f"gtfs_{name}.zip")

    def read(self, table):
        if table not in self.zip.namelist():
            return []
        return csv.DictReader(io.TextIOWrapper(self.zip.open(table), "utf-8-sig"))

    def typical_days(self, first, last):
        """The busiest weekday, Saturday and Sunday between "first" and "last" days from now -> set of service ids."""
        trips = Counter(t["service_id"] for t in self.read("trips.txt"))
        cal, exc = list(self.read("calendar.txt")), defaultdict(list)
        for e in self.read("calendar_dates.txt"):
            exc[e["date"]].append(e)
        days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
        best = {}
        start = dt.date.today()
        for d in (start + dt.timedelta(n) for n in range(first, last)):
            key = d.strftime("%Y%m%d")
            on = {c["service_id"] for c in cal if c["start_date"] <= key <= c["end_date"] and c[days[d.weekday()]] == "1"}
            for e in exc[key]:
                on.add(e["service_id"]) if e["exception_type"] == "1" else on.discard(e["service_id"])
            kind = "weekday" if d.weekday() < 5 else days[d.weekday()]
            score = sum(trips[s] for s in on)
            if score > best.get(kind, (0, None))[0]:
                best[kind] = (score, on)
        return {k: v[1] for k, v in best.items()}


def label_spot(route_type, lines, parts):
    """Where the map writes a route's name, as "lon,lat". Rail: the end of the line away from
    downtown. Buses with a long stretch in a rural region: a third of the way along."""
    if route_type in "012":
        ends = [Point(c) for c in (lambda g: (g.coords[0], g.coords[-1]))(max(lines, key=lambda g: g.length))]
        spot = max(ends, key=lambda q: q.distance(Point(-104.9995, 39.7527)))
    else:
        rural = COUNTIES[COUNTIES.region != "Metro Denver"].to_crs(26913).union_all()
        inside = MultiLineString(parts).intersection(rural)
        if inside.length < 30000:
            return ""
        inside = max(getattr(inside, "geoms", [inside]), key=lambda g: g.length)
        spot = gpd.GeoSeries([inside.interpolate(0.3, normalized=True)], crs=26913).to_crs(4326)[0]
    return f"{spot.x:.5f},{spot.y:.5f}"


def route_lines(name, agency, website, keep=lambda r: True):
    """One line per route, with the number of trips on a typical weekday / Saturday / Sunday."""
    feed = Feed(name)
    routes = {r["route_id"]: r for r in feed.read("routes.txt") if keep(r)}
    trips = [t for t in feed.read("trips.txt") if t["route_id"] in routes]
    # Use the schedule in effect now. Only routes with no service in the next two
    # weeks (seasonal or school-year routes) are looked up further ahead.
    now, later = feed.typical_days(0, 14), feed.typical_days(14, 75)
    running = {t["route_id"] for t in trips if any(t["service_id"] in on for on in now.values())}
    for rid in {t["route_id"] for t in trips if any(t["service_id"] in on for on in later.values())} - running:
        print("   starts later:", name, routes[rid]["route_short_name"], routes[rid]["route_long_name"])
    counts, shapes_used, trip_route = defaultdict(Counter), defaultdict(Counter), {}
    for t in trips:
        days = now if t["route_id"] in running else later
        active = [k for k, on in days.items() if t["service_id"] in on]
        for k in active:
            counts[t["route_id"]][k] += 1
        if active:
            trip_route[t["trip_id"]] = t["route_id"]
            shapes_used[t["route_id"]][t["shape_id"]] += 1

    wanted = set()
    for rid, used in shapes_used.items():                # skip rarely used variations
        wanted |= {s for s, n in used.items() if n >= 0.05 * sum(used.values())}
    pts = defaultdict(list)
    for p in feed.read("shapes.txt"):
        if p["shape_id"] in wanted:
            pts[p["shape_id"]].append((int(p["shape_pt_sequence"]), float(p["shape_pt_lon"]), float(p["shape_pt_lat"])))

    rows, geoms = [], []
    for rid, used in shapes_used.items():
        lines = [LineString([(x, y) for _, x, y in sorted(pts[s])]) for s in used if len(pts.get(s, [])) > 1]
        if not lines:
            print("   no shape for", agency, rid)
            continue
        merged = gpd.GeoSeries(lines, crs=4326).to_crs(26913).simplify(12)
        # Drop the parts of later variations that repeat a line already drawn
        drawn = None
        for g in sorted(merged, key=lambda g: -g.length):
            extra = g if drawn is None else g.difference(drawn.buffer(30))
            if not extra.is_empty:
                drawn = extra if drawn is None else unary_union([drawn, extra])
        parts = [p for p in getattr(drawn, "geoms", [drawn]) if p.geom_type == "LineString" and p.length > 40]
        r, c = routes[rid], counts[rid]
        short, long = (r.get("route_short_name") or "").strip(), (r.get("route_long_name") or "").strip()
        rows.append({"agency": agency, "route": long if short in ("", "CDOT Outrider") else f"{short} · {long}" if long else short,
                     "weekday_trips": c["weekday"], "saturday_trips": c["saturday"], "sunday_trips": c["sunday"],
                     "website": website, "_type": r["route_type"],
                     "line": short, "color": "#" + (r.get("route_color") or "1D4ED8"), "label_at": label_spot(r["route_type"], lines, parts)})
        geoms.append(MultiLineString(parts))
    lines = gpd.GeoDataFrame(rows, geometry=gpd.GeoSeries(geoms, crs=26913).to_crs(4326).values, crs=4326)

    # Stops, with the routes that use them
    label = {rid: (r.get("route_short_name") or "").strip() for rid, r in routes.items()}
    label = {rid: (routes[rid]["route_long_name"] if s in ("", "CDOT Outrider") else s) for rid, s in label.items()}
    served = defaultdict(set)
    for s in feed.read("stop_times.txt"):
        if s["trip_id"] in trip_route:
            served[s["stop_id"]].add(label[trip_route[s["trip_id"]]])
    stops = points([(float(s["stop_lon"]), float(s["stop_lat"]),
                     {"stop": s["stop_name"], "agency": agency, "routes": ", ".join(sorted(served[s["stop_id"]]))})
                    for s in feed.read("stops.txt") if s["stop_id"] in served])
    return lines, stops


# Rail lines that share a track are drawn side by side, like on a printed transit map.
# This is their order from left to right, looking along the track towards Union Station.
# It is chosen so that lines rarely cross where they split up.
LANE_ORDER = "WCDHLETRANBG"


def add_lanes(rail):
    """Gives every point of every rail line a "lane", stored as a third coordinate: 0 is the
    middle of the track, 1 is one line-width to the right, -0.5 half a width to the left.
    js/transit.js turns lanes into pixels."""
    union = gpd.GeoSeries([Point(-105.0005, 39.7537)], crs=4326).to_crs(26913)[0]
    rail = rail.to_crs(26913).copy()
    step = 50                                             # metres between points

    main = {}
    for line, geom in zip(rail.line, rail.geometry):
        longest = max(geom.geoms, key=lambda g: g.length)
        if Point(longest.coords[0]).distance(union) < Point(longest.coords[-1]).distance(union):
            longest = longest.reverse()                   # every line runs towards Union Station
        main[line] = longest

    def heading(g, d):
        a, b = g.interpolate(max(d - step, 0)), g.interpolate(min(d + step, g.length))
        n = a.distance(b) or 1
        return (b.x - a.x) / n, (b.y - a.y) / n

    def lanes(line):
        g = main[line]
        at = [min(i * step, g.length) for i in range(int(g.length // step) + 2)]
        # Which lines run along the same track at each point
        shared = []
        for d in at:
            q, (hx, hy) = g.interpolate(d), heading(g, d)
            group = {line}
            for other, o in main.items():
                if other != line and o.distance(q) < 60:
                    ox, oy = heading(o, o.project(q))
                    if abs(hx * ox + hy * oy) > 0.85:
                        group.add(other)
            shared.append("".join(sorted(group, key=LANE_ORDER.find)))
        # Short stretches are crossings or gaps in the match, not shared track
        runs = []
        for i, group in enumerate(shared):
            if runs and runs[-1][0] == group:
                runs[-1][2] = i
            else:
                runs.append([group, i, i])
        long = [r for r in runs if (r[2] - r[1]) * step >= 600] or [max(runs, key=lambda r: r[2] - r[1])]
        merged = []
        for group, a, b in long:
            if merged and merged[-1][0] == group:
                merged[-1][2] = b
            else:
                merged.append([group, a if merged else 0, b])
        merged[-1][2] = len(at) - 1

        out = []
        for group, a, b in merged:
            first = main[group[0]]                        # all lines of a group follow this one
            lane = group.index(line) - (len(group) - 1) / 2
            spots = []
            # Leaves a gap at each end, where the line slides over to its next lane
            for i in range(a + 2 if a else a, (b - 1 if b < len(at) - 1 else b) + 1):
                q = g.interpolate(at[i])
                on = first.interpolate(first.project(q))
                q = on if on.distance(q) < 90 else q
                if not spots or q.distance(Point(spots[-1])) > 5:
                    spots.append((q.x, q.y))
            if len(spots) > 1:
                spots = LineString(spots).simplify(6).coords
            hx, hy = heading(g, at[(a + b) // 2])
            fx, fy = heading(first, first.project(g.interpolate(at[(a + b) // 2])))
            side = 1 if hx * fx + hy * fy > 0 else -1
            out += [(x, y, lane * side) for x, y in spots]
        print("   rail", line, [(g_, (b - a) * step) for g_, a, b in merged])
        return LineString(out)

    rail["geometry"] = [MultiLineString([lanes(line)]) for line in rail.line]
    return rail.to_crs(4326)


def build_stations(stops, rail):
    """One point per rail station (the stops file has one per platform)."""
    letters = set(rail.line)
    flat = rail.to_crs(26913)
    groups = defaultdict(lambda: [set(), []])
    served = stops[(stops.agency == "RTD") & stops.routes.apply(lambda r: bool(set(r.split(", ")) & letters))].to_crs(26913)
    for stop, routes, q in zip(served.stop, served.routes, served.geometry):
        name = re.sub(r"\s+(Center Track|Track \d+|[NSEW]-Bound)$", "", stop).replace("Stn", "Station")
        name = re.sub(r"\s+Station$", "", name).replace("Ridgegate", "RidgeGate").replace(" / ", "/")
        name = {"Union": "Union Station"}.get(name, name)
        groups[name][0].update(set(routes.split(", ")) & letters)
        groups[name][1].append(q)
    middles = {name: MultiPoint(q).centroid for name, (_, q) in groups.items()}
    ends = defaultdict(set)                               # station -> lines that end there
    for line, g in zip(flat.line, flat.geometry):
        for c in (g.geoms[0].coords[0], g.geoms[-1].coords[-1]):
            ends[min((n for n in groups if line in groups[n][0]), key=lambda n: middles[n].distance(Point(c[:2])))].add(line)
    rows = []
    for name, (lines, platforms) in groups.items():
        middle = middles[name]
        near = [g for line, g in zip(flat.line, flat.geometry) if line in lines]
        track = min(near, key=middle.distance)
        spot = track.interpolate(track.project(middle)) if track.geom_type == "LineString" else nearest_points(track, middle)[0]
        rows.append({"name": name, "agency": "RTD", "lines": ", ".join(sorted(lines)),
                     "major": int(len(ends[name]) * 2 >= len(lines)), "geometry": Point(spot.x, spot.y)})
    return locate(gpd.GeoDataFrame(rows, crs=26913).to_crs(4326))


def build_fixed_routes():
    rtd, rtd_stops = route_lines("rtd", "RTD", "https://www.rtd-denver.com")
    rail = rtd[rtd._type.isin(["0", "1", "2"])]
    local = [rtd[rtd._type == "3"]]
    stops = [rtd_stops]
    for name, agency, site in [
        ("via", "Via Mobility Services", "https://viacolorado.org"),
        ("golden", "City of Golden (Ore Cart)", "https://www.cityofgolden.gov/services/ore_cart/index.php"),
        ("cu", "CU Boulder Buff Bus", "https://www.colorado.edu/pts/"),
        ("freedom", "The SLV Freedom Company", "https://www.tslvfc.org/"),
    ]:
        l, s = route_lines(name, agency, site)
        local.append(l); stops.append(s)
    intercity = []
    for name, agency in [("bustang", "Bustang"), ("outrider", "Bustang Outrider")]:
        l, s = route_lines(name, agency, "https://ridebustang.com")
        intercity.append(l); stops.append(s)
    area = COUNTIES.union_all()
    tidy = lambda x: x[x.intersects(area)].drop(columns="_type")
    return (add_lanes(tidy(rail)), tidy(pd.concat(local, ignore_index=True)),
            tidy(pd.concat(intercity, ignore_index=True)), locate(pd.concat(stops, ignore_index=True)))


def build_on_demand():
    rows = []
    for name, agency in [
        ("bacacounty", "Baca Area Transportation"), ("bentcounty", "Bent County Transportation"),
        ("kiowacounty", "Kiowa County Transit"), ("lajunta", "La Junta Transit"), ("prowerscounty", "Prowers Area Transit"),
        ("adamscounty", "Adams County"), ("broomfield", "City and County of Broomfield"),
        ("lakewoodrides", "City of Lakewood"), ("omnibus", "City of Littleton"),
    ]:
        feed = Feed(name)
        areas = {f["id"]: shape(f["geometry"]).buffer(0) for f in json.load(feed.zip.open("locations.geojson"))["features"]}
        # First rows of each trip say where riders can be picked up
        trip_route = {t["trip_id"]: t["route_id"] for t in feed.read("trips.txt")}
        routes = {r["route_id"]: r for r in feed.read("routes.txt")}
        rules = {b["booking_rule_id"]: b for b in feed.read("booking_rules.txt")}
        pick, rule = defaultdict(set), {}
        for s in feed.read("stop_times.txt"):
            if s.get("location_id") and s["pickup_type"] != "1":
                rid = trip_route[s["trip_id"]]
                pick[rid].add(s["location_id"]); rule[rid] = s["pickup_booking_rule_id"]
        for rid, ids in pick.items():
            b = rules.get(rule[rid], {})
            # Littleton's feed lists two different numbers; trust the one in its instructions
            phone, told = b.get("phone_number", ""), re.findall(r"\(?\d{3}\)?[ -]?\d{3}-\d{4}", b.get("message", ""))
            if told and phone[-8:] not in [n[-8:] for n in told]:
                phone = told[0]
            rows.append({"service": routes[rid]["route_long_name"], "agency": agency, "phone": phone,
                         "how_to_ride": b.get("message", ""), "website": b.get("info_url", ""),
                         "geometry": unary_union([areas[i] for i in ids])})

    feed = Feed("rtdflex")
    areas = {a["area_id"]: wkt.loads(a["wkt"]).buffer(0) for a in feed.read("areas.txt")}
    flex = {r["route_id"]: r["route_long_name"] for r in feed.read("routes.txt") if "FlexRide" in r["route_long_name"]}
    trips = {t["trip_id"]: t["route_id"] for t in feed.read("trips.txt") if t["route_id"] in flex}
    used = defaultdict(set)
    for s in feed.read("stop_times.txt"):
        if s["trip_id"] in trips:
            used[trips[s["trip_id"]]] |= {s[k] for k in ("start_service_area_id", "end_service_area_id") if s.get(k)}
    for rid, ids in used.items():
        if not ids:
            print("   no zone for", flex[rid]); continue
        rows.append({"service": "RTD " + flex[rid], "agency": "RTD", "phone": "", "website": "https://www.rtd-denver.com/services/flexride",
                     "how_to_ride": "Shared-ride service that must be reserved. Open to anyone travelling within the zone.",
                     "geometry": unary_union([areas[i] for i in ids])})

    # Mountain Valley Transit publishes no map data. Its one remaining San Luis
    # Valley service (Antonito-Alamosa) is drawn along US 285 as an approximation.
    roads = gpd.read_file(CACHE / "roads.zip", bbox=(-106.1, 37.07, -105.86, 37.475)).to_crs(4326)
    road = unary_union(list(roads[roads.FULLNAME.str.contains("285", na=False)].clip((-106.1, 37.07, -105.86, 37.475)).simplify(0.0002)))
    rows.append({"service": "Antonito to Alamosa door-to-door", "agency": "Mountain Valley Transit", "phone": "719-530-8980",
                 "website": "https://mountainvalleytransit.com/antonito-to-alamosa/", "geometry": road,
                 "how_to_ride": "Mondays and Fridays. Call at least 2 business days ahead. Drawn along US 285 as an approximation: "
                                "the provider does not publish its zone as map data. Its other San Luis Valley routes are paused "
                                "indefinitely (provider website, December 2026)."})
    z = gpd.GeoDataFrame(rows, crs=4326)
    z["geometry"] = z.geometry.simplify(0.0002)
    # Region: the one holding most of the service area
    z["region"] = [max(REGIONS, key=lambda r: g.intersection(COUNTIES[COUNTIES.region == r].union_all()).length) for g in z.geometry]
    return z.assign(size=z.to_crs(26913).area).sort_values("size", ascending=False).drop(columns="size")


# ------------------------------------------------------ schools, hospitals ---

LEVELS = {"PK": "PK", "KG": "K"}


def build_schools():
    grade = lambda g: LEVELS.get(g, g.lstrip("0"))
    rows, dropped = [], 0
    for f in json.loads((CACHE / "public_schools.json").read_text())["features"]:
        p = f["properties"]
        if p["VIRTUAL"] == "Full Virtual":                # no building to travel to
            dropped += 1
            continue
        rows.append((p["LONCOD"], p["LATCOD"], {
            "name": p["SCH_NAME"], "district": p["LEA_NAME"], "level": p["SCHOOL_LEVEL"],
            "school_type": p["SCHOOL_TYPE_TEXT"] + (" (charter)" if p["CHARTER_TEXT"] == "Yes" else ""),
            "grades": f"{grade(p['GSLO'])}–{grade(p['GSHI'])}", "students": p["TOTAL"] if p["TOTAL"] and p["TOTAL"] > 0 else None,
            "address": f"{title(p['LSTREET1'])}, {title(p['LCITY'])}, CO {p['LZIP']}", "phone": p["PHONE"]}))
    print("   fully online public schools left out (statewide):", dropped)
    save(locate(points(rows)), "Public_Schools.geojson")
    save(locate(points([(p["LON"], p["LAT"], {"name": title(p["NAME"]), "address": f"{title(p['STREET'])}, {title(p['CITY'])}, CO {p['ZIP']}"})
                        for p in (f["properties"] for f in json.loads((CACHE / "private_schools.json").read_text())["features"])])),
         "Private_Schools.geojson")


def build_hospitals():
    kinds = {"SHORT TERM": "General hospital", "LICENSED GENERAL": "General hospital", "CRITICAL ACCESS HOSPITALS": "Critical access hospital",
             "CHILDRENS": "Children's hospital", "PSYCHIATRIC": "Psychiatric hospital", "LICENSED PSYCH": "Psychiatric hospital",
             "REHABILITATION": "Rehabilitation hospital", "LONG TERM": "Long-term care hospital"}
    rows = []
    for f in json.loads((DPS / "CDPHE_Health_Facilities.geojson").read_text())["features"]:
        p = f["properties"]
        # Transplant programs and hospital units repeat a hospital already listed
        if p["Map_Symbol"] == "Hospital" and p["Operating_Status"] == "Active" and p["Facility_Type_Detail"] in kinds:
            street, _, rest = p["Address_Full"].partition(",")
            city = rest.split(",")[0].strip()
            name = title(p["Facility_Name"].replace("....", " -")).replace("Hca Healthone", "HCA HealthONE").replace("Pam ", "PAM ") \
                .replace("Adventhealth", "AdventHealth").replace("Uchealth", "UCHealth").replace("Orthocolorado", "OrthoColorado").replace("-denver", " Denver")
            rows.append((p["Longitude"], p["Latitude"], {"name": name, "type": kinds[p["Facility_Type_Detail"]],
                         "address": f"{title(street)}, {title(city)}, CO {p['Address_Full'][-5:]}", "phone": p["Telephone"],
                         "beds": p["Licensed_Beds_Total"] or None, "trauma": p.get("Designation_Level") if "Level" in str(p.get("Designation_Level")) else None}))
    for f in json.loads((G2W / "Veterans_Employment_and_Reentry.geojson").read_text())["features"]:
        p = f["properties"]                                # federal, so not in the state's license list
        if "medical center" in p.get("facility_type", "").lower():
            rows.append((*f["geometry"]["coordinates"][:2], {"name": p["name"], "type": "Veterans Affairs hospital",
                         "address": f"{p['address']}, {p['city']}, CO {p['zip']}", "phone": p.get("phone")}))
    save(locate(points(rows)), "Hospitals.geojson")


# ------------------------------------------ workforce, treatment, colleges ---

def build_resources():
    def load(name):
        out = []
        for f in json.loads((G2W / f"{name}.geojson").read_text())["features"]:
            p = {k: v for k, v in f["properties"].items() if v not in (None, "")}
            street = p.get("address", "")
            if p.get("city") and p["city"].lower() not in street.lower().split(",")[-1] and "CO 8" not in street:
                street += f", {p['city']}, CO {p.get('zip', '')}".rstrip()
            p["address"] = street
            out.append((*f["geometry"]["coordinates"][:2], p))
        return out

    def pick(name, fields, target, where=lambda p: True):
        save(locate(points([(x, y, {k: p.get(k) for k in ["name", "address", "phone", "website"] + fields}) for x, y, p in load(name) if where(p)])), target)

    pick("Workforce_Centers", ["hours"], "Workforce_Centers.geojson")
    pick("DVR_Offices", ["services", "hours", "area_served"], "DVR_Offices.geojson")
    pick("Nonprofit_Workforce_Development_Programs", ["services", "eligibility", "program_cost"], "Nonprofit_Workforce_Programs.geojson")
    pick("Workforce_Development_Training_Providers", ["main_fields", "program_count"], "Job_Training_Providers.geojson")
    pick("Community_Colleges_and_Technical_Schools", ["school_type"], "Colleges_and_Technical_Schools.geojson")
    pick("Adult_Education_and_GED_Programs", ["services"], "Adult_Education_and_GED.geojson")
    pick("IPS_Agencies", ["site_type", "program_info", "area_served"], "IPS_Agencies.geojson")
    # Entries placed only approximately have no physical location to visit
    pick("Recovery_Friendly_Employers", ["rfw_status"], "Recovery_Friendly_Workplaces.geojson",
         lambda p: not p["geocode"].startswith("APPROXIMATE"))
    care = ["services", "type_of_care", "payment_accepted", "special_programs"]
    name = "Substance_Use_and_Mental_Health_Treatment"
    is_sud = lambda p: any(w in p["facility_types"].lower() for w in ("substance", "opioid"))
    pick(name, care, "SUD_Treatment.geojson", is_sud)
    pick(name, care, "Mental_Health_Treatment.geojson", lambda p: not is_sud(p))

    # Sites named in the program plan. The two pilot partners come from the treatment
    # list, which repeats some clinics, so keep one entry per street number.
    role = "Pilot partner. The plan does not say which of its locations will host the program"
    partners, seen = [], set()
    for x, y, p in load(name):
        for org in ("Denver Recovery Group", "Creative Treatment Options"):
            key = (org, p["address"].split()[0])
            if p["name"].startswith(org) and key not in seen:
                seen.add(key)
                partners.append((x, y, {"name": org, "role": role, **{k: p.get(k) for k in ("address", "phone", "website")}}))
    # Fort Lyon is not in the treatment list. Location from OpenStreetMap.
    partners.append((-103.13629, 38.07835, {
        "name": "Fort Lyon Supportive Residential Community",
        "role": "Community partner, and an example host site in the plan. Run by the Colorado Coalition for the Homeless",
        "address": "30999 County Road 15, Las Animas, CO 81054", "website": "https://doh.colorado.gov/more-about-fort-lyon"}))
    save(locate(points(partners)), "Program_Partner_Sites.geojson")


if __name__ == "__main__":
    download()
    COUNTIES = build_counties()
    rail, local, intercity, stops = build_fixed_routes()
    zones = build_on_demand()
    save(build_tracts(stops, zones, pd.concat([rail, local, intercity])), "Census_Tracts_SVI.geojson")
    # The name goes in the middle of the county's largest piece. If the middle is
    # outside it (an odd shape), it goes in the roomiest spot instead.
    flat = COUNTIES.to_crs(26913).geometry
    pieces = [max(getattr(g, "geoms", [g]), key=lambda p: p.area) for g in flat]
    spots = [p.centroid if p.contains(p.centroid) else polylabel(p, 200) for p in pieces]
    spots = gpd.GeoSeries(spots, crs=26913).to_crs(4326)
    save(COUNTIES.assign(label_at=[f"{q.x:.4f},{q.y:.4f}" for q in spots]), "Counties.geojson", 4)
    edges = COUNTIES.to_crs(26913).dissolve("region").reset_index()
    save(edges.to_crs(4326)[["region", "geometry"]], "Regions.geojson")
    save(rail, "Transit_Rail.geojson")
    save(local, "Transit_Local_Bus.geojson")
    save(intercity, "Transit_Intercity_Bus.geojson")
    save(zones, "Transit_On_Demand.geojson")
    save(stops, "Transit_Stops.geojson")
    save(build_stations(stops, rail), "Transit_Stations.geojson")
    build_schools(); build_hospitals(); build_resources()
