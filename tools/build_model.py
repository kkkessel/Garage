"""Build the Priora sedan STL in millimetres and its viewer material data."""
from base64 import b64encode
from math import cos, sin, sqrt, pi, exp
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
STL = ROOT / "assets" / "Priora-Sochi-360.stl"
vertices = []
indices = []

PAINT = (90, 101, 98, 1)
RUBBER = (27, 28, 29, 6)
TREAD = (36, 37, 39, 6)
ARCH = (29, 30, 32, 0)
SEAM = (46, 49, 50, 0)
TRIM = (36, 38, 40, 0)
GLASS = (25, 38, 45, 2)
CHROME = (200, 201, 202, 3)
ALLOY = (172, 173, 175, 3)
STEEL = (85, 88, 93, 3)
LENS = (146, 162, 174, 4)
LIGHT = (223, 229, 232, 4)
AMBER = (184, 99, 31, 5)
RED = (151, 18, 30, 5)
REDLIGHT = (202, 29, 40, 5)
PLATE = (209, 211, 210, 0)
PROFILE = [
    (-2.20, .780, .790, .832, .290),
    (-2.03, .819, .862, .900, .255),
    (-1.78, .834, .898, .937, .245),
    (-1.30, .834, .924, .968, .231),
    (-.86, .827, .934, .978, .224),
    (-.27, .813, .932, .979, .220),
    (.29, .814, .899, .957, .223),
    (.80, .822, .869, .943, .224),
    (1.25, .835, .839, .919, .230),
    (1.60, .832, .810, .874, .239),
    (1.87, .817, .792, .842, .252),
    (2.15, .790, .754, .804, .284),
]
CABIN = [
    (-1.39, .684, .932, .615, .939),
    (-1.18, .699, .934, .591, 1.063),
    (-.91, .710, .938, .569, 1.237),
    (-.68, .710, .943, .571, 1.371),
    (-.44, .707, .934, .571, 1.414),
    (-.23, .704, .924, .562, 1.424),
    (.00, .697, .911, .550, 1.417),
    (.17, .692, .898, .531, 1.390),
    (.36, .681, .889, .548, 1.288),
    (.60, .665, .887, .576, 1.125),
    (.82, .650, .899, .616, .944),
    (.87, .646, .907, .622, .917),
]
AXLES = (-1.246, 1.246)
TIRE_Y = .291


def lerp(a, b, t):
    return a + (b - a) * t


def clamp(a, minimum=0, maximum=1):
    return max(minimum, min(maximum, a))


def normalized(v):
    magnitude = sqrt(sum(a * a for a in v))
    return tuple(a / magnitude for a in v) if magnitude > 1e-10 else (0, 1, 0)


def minus(a, b):
    return tuple(p - q for p, q in zip(a, b))


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def profile(table, z):
    """Cubic interpolation through widths and heights at the main body stations."""
    i = next((idx for idx in range(len(table) - 1) if z <= table[idx + 1][0]), len(table) - 2)
    a, b = table[i:i+2]
    p, q = table[max(0, i - 1)], table[min(len(table) - 1, i + 2)]
    span = b[0] - a[0]
    t = clamp((z - a[0]) / span)
    result = []
    for j in range(1, len(a)):
        v0, v1 = span * (b[j] - p[j]) / (b[0] - p[0]), span * (q[j] - a[j]) / (q[0] - a[0])
        result.append((2*t**3 - 3*t*t + 1)*a[j] + (-2*t**3 + 3*t*t)*b[j] + (t**3 - 2*t*t + t)*v0 + (t**3 - t*t)*v1)
    return result


def mesh(points, faces, material, outward=None):
    if not faces:
        return
    normals = [[0., 0., 0.] for _ in points]
    directions = [cross(minus(points[b], points[a]), minus(points[c], points[a])) for a, b, c in faces]
    reverse = outward is not None and sum(sum(n * d for n, d in zip(normal, outward)) for normal in directions) < 0
    base = len(vertices)
    for (a, b, c), direction in zip(faces, directions):
        for i in (a, b, c):
            for axis in range(3):
                normals[i][axis] += direction[axis] * (-1 if reverse else 1)
        indices.extend((base+a, base+c, base+b) if reverse else (base+a, base+b, base+c))
    vertices.extend((*p, *normalized(n), *material) for p, n in zip(points, normals))


def grid(rows, columns, point, material, outward):
    points = [point(i, j) for i in range(rows) for j in range(columns)]
    faces = []
    for i in range(rows - 1):
        for j in range(columns - 1):
            a = i * columns + j
            b = a + columns
            faces.extend(((a, b, b + 1), (a, b + 1, a + 1)))
    mesh(points, faces, material, outward)


def patch(outline, project, material, outward, rings=3):
    """Sample a convex outline against a sculpted surface."""
    cx = sum(p[0] for p in outline) / len(outline)
    cy = sum(p[1] for p in outline) / len(outline)
    points = [project(cx, cy)]
    count = len(outline)
    faces = []
    for ring in range(1, rings + 1):
        points.extend(project(lerp(cx, a, ring/rings), lerp(cy, b, ring/rings)) for a, b in outline)
    for j in range(count):
        faces.append((0, 1+j, 1+(j+1)%count))
    for k in range(rings - 1):
        for j in range(count):
            a = 1 + k*count + j
            b = 1 + k*count + (j+1)%count
            faces.extend(((a, a+count, b+count), (a, b+count, b)))
    mesh(points, faces, material, outward)


def circle(cx, cy, rx, ry, count=28):
    return [(cx + rx*cos(2*pi*i/count), cy + ry*sin(2*pi*i/count)) for i in range(count)]


def rounded(points, fraction=.16):
    outline = []
    for a, b in zip(points, points[1:] + points[:1]):
        outline.extend(tuple(lerp(p, q, t) for p, q in zip(a, b)) for t in (fraction, 1-fraction))
    return outline


def stroke(points, width, material, outward):
    """Thin modeled trim, placed on the surface by the caller."""
    points = [point for i, point in enumerate(points) if i == 0 or point != points[i - 1]]
    if len(points) < 2:
        return
    edges = []
    for i, point in enumerate(points):
        tangent = minus(points[min(i+1, len(points)-1)], points[max(0, i-1)])
        offset = normalized(cross(tangent, outward))
        edges.append([tuple(a + side*width*.5*b for a, b in zip(point, offset)) for side in (-1, 1)])
    grid(len(edges), 2, lambda i, j: edges[i][j], material, outward)


def body_z(z, x, y):
    front = clamp((z-1.60)/.55)
    rear = clamp((-z-1.65)/.55)
    side = (abs(x)/.83)**3
    return z - front**2*(.195*side + .083*clamp((.59-y)/.32)) + rear**2*(.166*side + .041*clamp((.49-y)/.27))


def body_side(z, y, side=1, offset=0):
    width, belt, _, bottom = profile(PROFILE, z)
    t = clamp((y-bottom)/(belt-bottom))
    # Convex door skin with a narrow sill and a rounded shoulder.
    ratio = lerp(.891, 1.005, sin(min(1.,t/.54)*pi/2)) - .049*clamp((t-.57)/.43)**2
    ratio += .0075 * exp(-((t-.69)/.074)**2) * (1-clamp((abs(z)-1.48)/.59))
    x = width*ratio*side
    return x+side*offset, y, body_z(z,x,y)


def deck(z, x, lift=0):
    width, belt, crown, _ = profile(PROFILE, z)
    u = min(1., abs(x)/(width*.956))
    y = belt + (crown-belt)*(1-u**2.25)
    if .82 < z < 2.15:
        y += .009 * sin(pi*(z-.82)/1.33) * exp(-((u-.62)/.12)**2)
    return x, y+lift, body_z(z,x,y)


def arch_y(z, stock):
    top = stock
    for axle in AXLES:
        span = (z-axle)/.339
        if abs(span) < 1:
            top = max(top, .221 + .393*sqrt(1-span*span))
    return top


def build_body():
    stations = sorted(set([lerp(PROFILE[0][0], PROFILE[-1][0], i/110) for i in range(111)]
        + [axle+v for axle in AXLES for v in [-.342,-.339,-.335,-.325,-.31,-.27,.27,.31,.325,.335,.339,.342]]))
    heights = [profile(PROFILE, z) for z in stations]
    for side in (-1, 1):
        grid(len(stations), 14, lambda i,j: body_side(stations[i],
            lerp(arch_y(stations[i], heights[i][3]), heights[i][1], j/13), side), PAINT, (side,0,0))
    grid(len(stations), 21, lambda i,j: deck(stations[i], (j/10-1)*heights[i][0]*.956), PAINT, (0,1,0))
    for end, z in ((1, 2.15), (-1, -2.20)):
        width, _, _, bottom = profile(PROFILE, z)
        def fascia(i, j):
            u = j/12-1
            x = u*width*.956
            y_top = deck(z,x)[1]
            y = lerp(bottom, y_top, i/14)
            if abs(u) > 0:
                x = u*body_side(z, min(y,profile(PROFILE,z)[1]))[0]
            return x,y,body_z(z,x,y)
        grid(15, 25, fascia, PAINT, (0,0,end))
    grid(len(stations), 3, lambda i,j: body_side(stations[i], heights[i][3], j-1), ARCH, (0,-1,0))
    for side in (-1, 1):
        for axle in AXLES:
            def well(i, j):
                z = axle+.339*cos(pi*i/42)
                y = .221+.393*sin(pi*i/42)
                p = body_side(z,y,side)
                return p[0]-side*j*.08,p[1],p[2]
            grid(43, 3, well, ARCH, (0,-1,0))
            lip = [body_side(axle+.341*cos(pi*i/46), .221+.398*sin(pi*i/46), side, .003) for i in range(47)]
            stroke(lip,.013,PAINT,(side,0,0))


def cabin_side(z, t, side, offset=0):
    xb,yb,xt,yt = profile(CABIN,z)
    return (lerp(xb,xt,t)+.018*sin(pi*t))*side+side*offset, lerp(yb,yt,t), z


def cabin_top(z, u, lift=0):
    _,_,x,y = profile(CABIN,z)
    return x*u, y + .021*(1-u*u) + lift, z


def build_cabin():
    stations = [lerp(CABIN[0][0],CABIN[-1][0],i/57) for i in range(58)]
    grid(58, 21, lambda i,j: cabin_top(stations[i],j/10-1), PAINT, (0,1,0))
    for side in (-1,1):
        grid(58, 13, lambda i,j: cabin_side(stations[i],j/12,side), PAINT, (side,0,0))
        front_window = [(-.283,.14),(.688,.16),(.747,.26),(.585,.77),(.35,.91),(.03,.93),(-.240,.92)]
        rear_window = [(-1.005,.17),(-.370,.15),(-.334,.92),(-.595,.90),(-.763,.82),(-1.044,.38)]
        quarter = [(-1.268,.21),(-1.063,.17),(-1.109,.53),(-1.232,.52)]
        for shape in (front_window, rear_window, quarter):
            outline = []
            shape = rounded(shape, .115)
            for a,b in zip(shape, shape[1:]+shape[:1]):
                outline.extend((lerp(a[0],b[0],s/5),lerp(a[1],b[1],s/5)) for s in range(5))
            patch(outline, lambda z,t: cabin_side(z,t,side,.007), TRIM, (side,0,0), 8)
            cz = sum(z for z,_ in outline)/len(outline)
            ct = sum(t for _,t in outline)/len(outline)
            glass = [(lerp(cz,z,.967),lerp(ct,t,.940)) for z,t in outline]
            patch(glass, lambda z,t: cabin_side(z,t,side,.012), GLASS, (side,0,0), 8)
        pillar = [(-.374,.15),(-.272,.15),(-.242,.91),(-.339,.91)]
        patch(pillar, lambda z,t: cabin_side(z,t,side,.010), TRIM, (side,0,0), 7)
        stroke([cabin_side(lerp(-1.22,.72,i/42),.125,side,.008) for i in range(43)],.009,TRIM,(side,0,0))
    for a,b in ((.223,.832), (-1.335,-.717)):
        def windscreen(i,j, shrink=0, lift=.006):
            t = i/18
            u = (j/13-1)*(.961-shrink-.037*abs(2*t-1)**5)
            z = lerp(a+shrink*.33,b-shrink*.33,t)
            z += (u*u*.035 if a < 0 else -u*u*.025)
            return cabin_top(z,u,lift)
        grid(19,27,windscreen,TRIM,(0,1,0))
        grid(19,27,lambda i,j: windscreen(i,j,.041,.010),GLASS,(0,1,0))
    for band in range(8):
        z = lerp(-1.284,-.795,band/7)
        stroke([cabin_top(z,j*.087-.87,.0128) for j in range(21)],.00125,(76,63,53,2),(0,1,0))
    for x in (-.37,.19):
        stroke([cabin_top(.816-i*.0072, x+.043*i, .018) for i in range(10)],.012,TRIM,(0,1,0))
        stroke([cabin_top(.765-i*.003, x+.116+.026*i, .022) for i in range(12)],.009,STEEL,(0,1,0))


def build_side_details():
    for side in (-1,1):
        for z, lean in [(.773,.155),(-.298,-.012),(-1.320,-.188)]:
            points = [body_side(z+lean*(1-i/16), lerp(.249,profile(PROFILE,z)[1]-.010,i/16), side,.004) for i in range(17)]
            points = [p for p in points if p[1] > arch_y(p[2],.235)+.009]
            stroke(points,.006,SEAM,(side,0,0))
        for z in (-.99,-.228):
            y = profile(PROFILE,z)[1] - .072
            patch(circle(z,y,.074,.017,20),lambda a,b:body_side(a,b,side,.009),TRIM,(side,0,0))
            patch(circle(z+.004,y+.004,.064,.010,20),lambda a,b:body_side(a,b,side,.017),PAINT,(side,0,0))
        stroke([body_side(lerp(-.89,.89,i/29),.288,side,.004) for i in range(30)],.010,SEAM,(side,0,0))
        stroke([body_side(lerp(1.587,2.127,i/20),lerp(.682,.569,i/20),side,.005) for i in range(21)],
               .0048,SEAM,(side,0,0))
        stroke([body_side(lerp(-1.572,-2.163,i/24),lerp(.586,.544,i/24),side,.005) for i in range(25)],
               .0048,SEAM,(side,0,0))
        stroke([body_side(z,.68+.039*sin(i*pi/42),side,.002) for i,z in enumerate([lerp(-1.91,1.64,j/42) for j in range(43)])],.005,PAINT,(side,0,0))
        patch(circle(1.055,.775,.034,.015,18),lambda z,y:body_side(z,y,side,.007),TRIM,(side,0,0))
        patch(circle(1.055,.776,.025,.009,18),lambda z,y:body_side(z,y,side,.010),AMBER,(side,0,0))
        ellipsoid((side*.735, .958, .688),(.064,.049,.077), TRIM)
        ellipsoid((side*.838, .991, .649),(.126,.072,.118), PAINT)
        ellipsoid((side*.838, .955, .634),(.116,.025,.089), TRIM)
        patch(circle(side*.850,.990,.103,.057,24),lambda x,y:(x,y,.557+.037*((x-side*.850)/.103)**2),TRIM,(0,0,-1))
        patch(circle(side*.853,.992,.091,.046,24),lambda x,y:(x,y,.553+.035*((x-side*.850)/.103)**2),LENS,(0,0,-1))
    outline = [(-1.82,.755),(-1.67,.75),(-1.655,.772),(-1.655,.837),(-1.676,.853),(-1.81,.853),(-1.83,.832),(-1.83,.769)]
    stroke([body_side(z,y,-1,.008) for z,y in outline+outline[:1]],.006,SEAM,(-1,0,0))
    for side in (-1,1):
        stroke([deck(z,side*lerp(.636,.718,i/25),.006) for i,z in enumerate([lerp(.865,1.97,j/25) for j in range(26)])],.006,SEAM,(0,1,0))
        stroke([deck(z,side*.655,.004) for z in [lerp(-2.19,-1.34,i/18) for i in range(19)]],.006,SEAM,(0,1,0))


def cap(end, lift):
    z = 2.15 if end == 1 else -2.20
    return lambda x,y: (x,y,body_z(z,x,y)+lift*end)


def build_front():
    f = (0,0,1)
    grille = [(-.430,.767),(-.395,.708),(-.275,.676),(-.120,.670),(.120,.670),(.275,.676),(.395,.708),(.430,.767),(.213,.778),(0,.786),(-.213,.778)]
    patch(grille,cap(1,.011),CHROME,f,7)
    patch([(x*.955,.727+(y-.727)*.82) for x,y in grille],cap(1,.017),TRIM,f,7)
    for band in range(4):
        y = .697 + band*.020
        extent = .305 + band*.020
        for cell in range(-9, 10):
            x = cell*.039 + (band % 2)*.0195
            if abs(x)+.016 > extent:
                continue
            rim = circle(x,y,.019,.012,6)
            stroke([cap(1,.022)(a,b) for a,b in rim+rim[:1]],.0028,STEEL,f)
    emblem(1,.739)
    lower = [(-.490,.465),(-.468,.346),(-.396,.321),(.396,.321),(.468,.346),(.490,.465)]
    patch(lower,cap(1,.013),TRIM,f,9)
    for y in (.344,.370,.397,.424,.451):
        stroke([cap(1,.020)(x,y) for x in [lerp(-.419,.419,i/20) for i in range(21)]],.006,STEEL,f)
    plate(1,.549)
    for side in (-1,1):
        def headlight(u, y, lift):
            if u <= .64:
                edge = abs(body_side(2.15, y)[0])
                x = lerp(.412, edge, u/.64)
                top = deck(2.15,x)[1]
                y = min(y, top-.003)
                return x*side+side*lift*(u/.64)**2, y, body_z(2.15,x,y)+lift*(1-(u/.64)**2)
            z = lerp(2.15,1.724,(u-.64)/.36)
            return body_side(z,min(y,profile(PROFILE,z)[1]-.003),side,lift)

        lamp = rounded([(0,.720),(.10,.690),(.28,.663),(.54,.652),(.68,.655),(.86,.694),(.99,.757),
                        (1,.785),(.923,.808),(.824,.791),(.65,.756),(.50,.752),(.30,.761),(.12,.746)],.135)
        patch(lamp,lambda u,y: headlight(u,y,.015),TRIM,(side*.55,0,1),8)
        inner = [(lerp(.54,u,.952),lerp(.719,y,.89)) for u,y in lamp]
        patch(inner,lambda u,y: headlight(u,y,.020),LENS,(side*.55,0,1),8)
        direction = (side*.55,0,1)
        for cx,cy,r,ry in ((.183,.714,.089,.026),(.438,.708,.119,.039),(.811,.728,.078,.026)):
            patch(circle(cx,cy,r,ry,27),lambda u,y:headlight(u,y,.024),TRIM,direction)
            patch(circle(cx,cy,r*.91,ry*.87,25),lambda u,y:headlight(u,y,.028),CHROME,direction)
            patch(circle(cx+.006,cy+.002,r*.59,ry*.60,23),lambda u,y:headlight(u,y,.032),LENS,direction)
            patch(circle(cx+.007,cy+.008,r*.26,ry*.33,17),lambda u,y:headlight(u,y,.034),LIGHT,direction)
        running = [(.079,.703),(.205,.688),(.405,.674),(.598,.669),(.738,.685),(.864,.723),(.946,.751)]
        stroke([headlight(u,y,.033) for u,y in running],.005,LIGHT,(side*.45,0,1))
        pod = [(.565,.431),(.597,.376),(.702,.369),(.743,.395),(.756,.444),(.599,.445)]
        patch(pod,lambda x,y:cap(1,.018)(x*side,y),TRIM,f,6)
        patch(circle(side*.670,.411,.037,.031,24),cap(1,.027),CHROME,f)
        patch(circle(side*.670,.411,.025,.022,18),cap(1,.033),LENS,f)


def plate(end,y):
    p = lambda x,v: cap(end,.023)(x,v+y)
    patch([(-.217,-.056),(.217,-.056),(.224,.056),(-.224,.056)],p,TRIM,(0,0,end),7)
    patch([(-.206,-.044),(.206,-.044),(.212,.043),(-.212,.043)],lambda x,v:cap(end,.030)(x,v+y),PLATE,(0,0,end),7)
    letters = [
        [[(0,.026),(0,-.021),(.035,-.021)]],
        [[(0,-.021),(.020,.026),(.040,-.021)], [(.008,-.004),(.033,-.004)]],
        [[(0,-.021),(0,.026),(.020,.026),(.037,.013),(.037,-.008),(.020,-.021),(0,-.021)]],
        [[(0,-.021),(.020,.026),(.040,-.021)], [(.008,-.004),(.033,-.004)]],
    ]
    for i, letter in enumerate(letters):
        for path in letter:
            stroke([cap(end,.034)((-.106+i*.058+x)*end,y+v) for x,v in path],.006,TRIM,(0,0,end))


def emblem(end, y):
    direction = (0,0,end)
    patch(circle(0,y,.054,.030,32),cap(end,.026),CHROME,direction)
    patch(circle(0,y,.046,.023,28),cap(end,.031),TRIM,direction)
    stroke([cap(end,.039)(a,y+b) for a,b in [(-.031,-.006),(-.006,-.009),(.017,.002),(.030,.014),(.002,.003),(.005,.016),(-.010,.011)]],.006,CHROME,direction)


def build_rear():
    rear = (0,0,-1)
    patch([(-.506,.735),(-.412,.708),(.412,.708),(.506,.735),(.423,.753),(-.423,.753)],cap(-1,.014),TRIM,rear,6)
    patch([(-.379,.699),(.379,.699),(.356,.715),(-.356,.715)],cap(-1,.022),CHROME,rear,6)
    plate(-1,.630)
    emblem(-1,.773)
    stroke([cap(-1,.009)(x,.535+.013*(x/.72)**2) for x in [lerp(-.72,.72,i/34) for i in range(35)]],
           .0048,SEAM,rear)
    stroke([cap(-1,.015)(x,.345-.017*(1-(x/.61)**2)) for x in [lerp(-.61,.61,i/26) for i in range(27)]],.026,TRIM,rear)
    for side in (-1,1):
        def taillight(u, y, lift):
            if u <= .61:
                edge = abs(body_side(-2.20, y)[0])
                x = lerp(.505,edge,u/.61)
                y = min(y, deck(-2.20,x)[1]-.003)
                return x*side+side*lift*(u/.61)**2,y,body_z(-2.20,x,y)-lift*(1-(u/.61)**2)
            z = lerp(-2.20,-1.876,(u-.61)/.39)
            return body_side(z,min(y,profile(PROFILE,z)[1]-.003),side,lift)

        lamp = rounded([(0,.586),(.19,.563),(.53,.565),(.707,.592),(.852,.626),(1,.713),
                       (.947,.781),(.821,.825),(.654,.809),(.506,.788),(.321,.746),(.121,.651)],.12)
        direction = (side*.53,0,-1)
        patch(lamp,lambda u,y:taillight(u,y,.015),TRIM,direction,10)
        inner = [(lerp(.53,u,.941),lerp(.695,y,.92)) for u,y in lamp]
        patch(inner,lambda u,y:taillight(u,y,.021),RED,direction,10)
        clear = [(.115,.632),(.414,.625),(.668,.638),(.872,.702),(.842,.735),(.651,.694),(.395,.676),(.194,.679)]
        patch(clear,lambda u,y:taillight(u,y,.027),LENS,direction,8)
        for u,y,r in ((.258,.650,.073),(.446,.653,.062),(.683,.672,.077)):
            patch(circle(u,y,r,.018,21),lambda a,b:taillight(a,b,.032),CHROME if u != .446 else AMBER,direction)
        for line in [
            [(.085,.603),(.276,.589),(.484,.589),(.670,.615),(.800,.657)],
            [(.185,.698),(.378,.725),(.568,.754),(.747,.788),(.838,.795)],
        ]:
            stroke([taillight(u,y,.027) for u,y in line],.007,REDLIGHT,direction)
        patch(circle(side*.684,.328,.079,.016,24),cap(-1,.022),RED,rear)
    # Exhaust opening under the rear valance.
    tube_cap = lambda x,y:(x,y,-2.075)
    patch(circle(.592,.256,.049,.032,25),tube_cap,STEEL,rear)
    patch(circle(.592,.254,.037,.022,23),lambda x,y:(x,y,-2.079),TRIM,rear)


def ellipsoid(center, scales, material):
    points = []
    faces = []
    sectors = 26
    for i in range(15):
        lat = pi*i/14
        for j in range(sectors):
            longitude = 2*pi*j/sectors
            points.append(tuple(a+b*t for a,b,t in zip(center,scales,(sin(lat)*cos(longitude),cos(lat),sin(lat)*sin(longitude)))))
    for i in range(14):
        for j in range(sectors):
            a = i*sectors+j
            b = i*sectors+(j+1)%sectors
            faces.extend(((a,b,a+sectors),(b,b+sectors,a+sectors)))
    mesh(points,faces,material)


def lathe(side, axle, shape, material, sectors=54):
    points = []
    faces = []
    for x,radius in shape:
        points.extend(wheel_point(side,axle,x,radius,2*pi*j/sectors) for j in range(sectors))
    for i in range(len(shape)-1):
        for j in range(sectors):
            a = i*sectors+j
            b = i*sectors+(j+1)%sectors
            faces.extend(((a,b,a+sectors),(b,b+sectors,a+sectors)))
    if side == -1:
        faces = [(a,c,b) for a,b,c in faces]
    mesh(points,faces,material)


def wheel_point(side, axle, x, radius, angle):
    return side*x, max(.001, TIRE_Y+radius*cos(angle)), axle+radius*sin(angle)


def build_wheels():
    for side in (-1,1):
        for axle in AXLES:
            lathe(side,axle,[(.610,.180),(.608,.232),(.624,.265),(.647,.283),(.676,.289),(.726,.289),
                            (.750,.282),(.774,.264),(.785,.234),(.780,.196),(.771,.172)],RUBBER)
            lathe(side,axle,[(.662,.288),(.670,.291),(.681,.291),(.685,.290),(.723,.290),(.729,.291),(.737,.289)],TREAD)
            lathe(side,axle,[(.765,.248),(.777,.234),(.783,.225)],TREAD)
            for block in range(54):
                angle = block*2*pi/54
                for a,b,ra,rb,direction in ((.644,.667,.284,.290,1),(.728,.749,.291,.283,-1)):
                    points = [
                        wheel_point(side,axle,a,ra,angle-.045*direction),
                        wheel_point(side,axle,b,rb,angle+.016*direction),
                        wheel_point(side,axle,b,rb,angle+.059*direction),
                        wheel_point(side,axle,a,ra,angle-.005*direction),
                    ]
                    mesh(points,[(0,1,2),(0,2,3)],TREAD,(0,cos(angle),sin(angle)))
            lathe(side,axle,[(.773,.186),(.782,.183),(.784,.174),(.774,.166),(.766,.159)],CHROME)
            lathe(side,axle,[(.729,.166),(.742,.151),(.750,.055),(.751,0.)],STEEL)
            lathe(side,axle,[(.728,.143),(.739,.139),(.741,.040),(.748,0.)],TRIM)
            for i in range(10):
                a = 2*pi*i/10+.09
                def spoke(x,r,t):
                    return side*x, TIRE_Y+r*cos(a)-t*sin(a), axle+r*sin(a)+t*cos(a)
                shape = [(.782,.044,-.016),(.784,.155,-.020),(.788,.172,-.012),(.791,.166,.012),(.781,.059,.013)]
                front = [spoke(*v) for v in shape]
                back = [spoke(x-.018,r,t) for x,r,t in shape]
                faces = [(0,i,i+1) for i in range(1,4)]
                mesh(front,faces,ALLOY,(side,0,0))
                for j in range(5):
                    k = (j+1)%5
                    edge_out = cross(minus(front[k],front[j]),(side,0,0))
                    mesh([front[j],front[k],back[k],back[j]],[(0,1,2),(0,2,3)],STEEL,edge_out)
            lathe(side,axle,[(.781,.048),(.793,.044),(.797,.027),(.797,0.)],CHROME,35)
            for i in range(4):
                a = pi*i/2+.24
                bolt = lambda u,v: (side*.799,TIRE_Y+u,axle+v)
                patch(circle(.034*cos(a),.034*sin(a),.005,.005,7),bolt,TRIM,(side,0,0),1)
            valve = lambda a,b: (side*.789,TIRE_Y+a,axle+b)
            patch(circle(-.135,.069,.009,.006,12),valve,TRIM,(side,0,0),2)


build_body()
build_cabin()
build_side_details()
build_front()
build_rear()
build_wheels()
assert len(vertices) < 65536
facets = bytearray()
lookup = []
for ia, ib, ic in zip(indices[::3],indices[1::3],indices[2::3]):
    points = [vertices[index][:3] for index in (ia,ib,ic)]
    direction = cross(minus(points[1],points[0]),minus(points[2],points[0]))
    if sum(value*value for value in direction) < 1e-16:
        continue
    normal = normalized(direction)
    nx,ny,nz = normal
    xyz_mm = [component for x,y,z in points for component in (x*1000,-z*1000,y*1000)]
    facets.extend(struct.pack("<12fH",nx,-nz,ny,*xyz_mm,0))
    lookup.extend((ia,ib,ic))

header = b"Garage | Lada Priora 2170 facelift | coordinates in millimetres".ljust(80,b" ")
stl = header + struct.pack("<I",len(lookup)//3) + facets
STL.parent.mkdir(exist_ok=True)
STL.write_bytes(stl)

# STL stores facet normals. This sidecar provides the smooth corner normals and separate finishes.
appearance = bytearray(struct.pack("<I",len(vertices)))
for _,_,_,nx,ny,nz,r,g,b,kind in vertices:
    appearance.extend(struct.pack("<3h4B",round(nx*32767),round(ny*32767),round(nz*32767),r,g,b,kind))
appearance.extend(struct.pack(f"<{len(lookup)}H",*lookup))
stl_base64 = b64encode(stl).decode()
surface_base64 = b64encode(appearance).decode()
(WEB / "model.js").write_text(f"window.GarageSTL = '{stl_base64}';\nwindow.GarageSurface = '{surface_base64}';\n")
print(f"{len(vertices):,} vertices, {len(lookup)//3:,} triangles, {len(stl):,} bytes of STL geometry")
