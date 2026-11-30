"""NSE 500 Constituent Universe & Sector Mapping.
Contains the curated list of Nifty 500 stocks, sector classifications,
and intelligent fallback heuristics for the broader NSE equity universe.
"""
from __future__ import annotations

from typing import Dict, Optional, Set, Tuple

# Comprehensive mapping of major Nifty 500 stocks with their primary sector and industry
NSE_500_COMPANIES: Dict[str, Dict[str, str]] = {
    # Banking & Financials
    "HDFCBANK": {"name": "HDFC Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Large Cap"},
    "ICICIBANK": {"name": "ICICI Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Large Cap"},
    "SBIN": {"name": "State Bank of India", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Large Cap"},
    "AXISBANK": {"name": "Axis Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Large Cap"},
    "KOTAKBANK": {"name": "Kotak Mahindra Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Large Cap"},
    "BAJFINANCE": {"name": "Bajaj Finance Ltd", "sector": "Banking & Financials", "industry": "NBFC", "cap": "Large Cap"},
    "BAJAJFINSV": {"name": "Bajaj Finserv Ltd", "sector": "Banking & Financials", "industry": "Financial Services", "cap": "Large Cap"},
    "INDUSINDBK": {"name": "IndusInd Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Large Cap"},
    "BANKBARODA": {"name": "Bank of Baroda", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Large Cap"},
    "PNB": {"name": "Punjab National Bank", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Large Cap"},
    "CANBK": {"name": "Canara Bank", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Large Cap"},
    "UNIONBANK": {"name": "Union Bank of India", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Mid Cap"},
    "IDFCFIRSTB": {"name": "IDFC First Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Mid Cap"},
    "FEDERALBNK": {"name": "The Federal Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Mid Cap"},
    "BANDHANBNK": {"name": "Bandhan Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Mid Cap"},
    "AUBANK": {"name": "AU Small Finance Bank Ltd", "sector": "Banking & Financials", "industry": "Small Finance Bank", "cap": "Mid Cap"},
    "CHOLAFIN": {"name": "Cholamandalam Investment and Finance Co", "sector": "Banking & Financials", "industry": "NBFC", "cap": "Large Cap"},
    "SHRIRAMFIN": {"name": "Shriram Finance Ltd", "sector": "Banking & Financials", "industry": "NBFC", "cap": "Large Cap"},
    "MUTHOOTFIN": {"name": "Muthoot Finance Ltd", "sector": "Banking & Financials", "industry": "NBFC", "cap": "Mid Cap"},
    "PFC": {"name": "Power Finance Corporation Ltd", "sector": "Banking & Financials", "industry": "NBFC / Infrastructure", "cap": "Large Cap"},
    "RECLTD": {"name": "REC Ltd", "sector": "Banking & Financials", "industry": "NBFC / Infrastructure", "cap": "Large Cap"},
    "HDFCLIFE": {"name": "HDFC Life Insurance Co Ltd", "sector": "Banking & Financials", "industry": "Life Insurance", "cap": "Large Cap"},
    "SBILIFE": {"name": "SBI Life Insurance Co Ltd", "sector": "Banking & Financials", "industry": "Life Insurance", "cap": "Large Cap"},
    "ICICIPRULI": {"name": "ICICI Prudential Life Insurance Co", "sector": "Banking & Financials", "industry": "Life Insurance", "cap": "Large Cap"},
    "ICICIGI": {"name": "ICICI Lombard General Insurance Co", "sector": "Banking & Financials", "industry": "General Insurance", "cap": "Large Cap"},
    "JIOFIN": {"name": "Jio Financial Services Ltd", "sector": "Banking & Financials", "industry": "Financial Services", "cap": "Large Cap"},
    "LICI": {"name": "Life Insurance Corporation of India", "sector": "Banking & Financials", "industry": "Life Insurance", "cap": "Large Cap"},
    "MANAPPURAM": {"name": "Manappuram Finance Ltd", "sector": "Banking & Financials", "industry": "NBFC", "cap": "Small Cap"},
    "M&MFIN": {"name": "Mahindra & Mahindra Financial Services", "sector": "Banking & Financials", "industry": "NBFC", "cap": "Mid Cap"},
    "POONAWALLA": {"name": "Poonawalla Fincorp Ltd", "sector": "Banking & Financials", "industry": "NBFC", "cap": "Mid Cap"},
    "LICHSGFIN": {"name": "LIC Housing Finance Ltd", "sector": "Banking & Financials", "industry": "Housing Finance", "cap": "Mid Cap"},
    "HUDCO": {"name": "Housing & Urban Development Corp", "sector": "Banking & Financials", "industry": "Housing Finance", "cap": "Mid Cap"},
    "IOB": {"name": "Indian Overseas Bank", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Mid Cap"},
    "INDIANB": {"name": "Indian Bank", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Mid Cap"},
    "UCOBANK": {"name": "UCO Bank", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Small Cap"},
    "CENTRALBK": {"name": "Central Bank of India", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Small Cap"},
    "BANKINDIA": {"name": "Bank of India", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Mid Cap"},
    "MAHABANK": {"name": "Bank of Maharashtra", "sector": "Banking & Financials", "industry": "Public Sector Bank", "cap": "Small Cap"},
    "KARURVYSYA": {"name": "Karur Vysya Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Small Cap"},
    "CUB": {"name": "City Union Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Small Cap"},
    "RBLBANK": {"name": "RBL Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Small Cap"},
    "YESBANK": {"name": "Yes Bank Ltd", "sector": "Banking & Financials", "industry": "Private Sector Bank", "cap": "Mid Cap"},
    "SBICARD": {"name": "SBI Cards and Payment Services Ltd", "sector": "Banking & Financials", "industry": "Card Services", "cap": "Large Cap"},
    "ANGELONE": {"name": "Angel One Ltd", "sector": "Banking & Financials", "industry": "Broking & Capital Markets", "cap": "Mid Cap"},
    "BSE": {"name": "BSE Ltd", "sector": "Banking & Financials", "industry": "Exchange", "cap": "Mid Cap"},
    "MCX": {"name": "Multi Commodity Exchange of India", "sector": "Banking & Financials", "industry": "Exchange", "cap": "Mid Cap"},
    "CDSL": {"name": "Central Depository Services (India)", "sector": "Banking & Financials", "industry": "Depository", "cap": "Mid Cap"},
    "CAMS": {"name": "Computer Age Management Services Ltd", "sector": "Banking & Financials", "industry": "Asset Management Support", "cap": "Mid Cap"},
    "KFINTECH": {"name": "KFin Technologies Ltd", "sector": "Banking & Financials", "industry": "Asset Management Support", "cap": "Small Cap"},
    "HDFCAMC": {"name": "HDFC Asset Management Company Ltd", "sector": "Banking & Financials", "industry": "Asset Management", "cap": "Large Cap"},
    "NAM-INDIA": {"name": "Nippon Life India Asset Management", "sector": "Banking & Financials", "industry": "Asset Management", "cap": "Mid Cap"},
    "UTIAMC": {"name": "UTI Asset Management Company Ltd", "sector": "Banking & Financials", "industry": "Asset Management", "cap": "Small Cap"},
    "360ONE": {"name": "360 ONE WAM Ltd", "sector": "Banking & Financials", "industry": "Wealth Management", "cap": "Mid Cap"},

    # Information Technology (IT)
    "TCS": {"name": "Tata Consultancy Services Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Large Cap"},
    "INFY": {"name": "Infosys Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Large Cap"},
    "HCLTECH": {"name": "HCL Technologies Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Large Cap"},
    "WIPRO": {"name": "Wipro Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Large Cap"},
    "TECHM": {"name": "Tech Mahindra Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Large Cap"},
    "LTIM": {"name": "LTIMindtree Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Large Cap"},
    "PERSISTENT": {"name": "Persistent Systems Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Large Cap"},
    "COFORGE": {"name": "Coforge Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Large Cap"},
    "MPHASIS": {"name": "Mphasis Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Mid Cap"},
    "KPITTECH": {"name": "KPIT Technologies Ltd", "sector": "Information Technology", "industry": "Automotive Software", "cap": "Mid Cap"},
    "TATAELXSI": {"name": "Tata Elxsi Ltd", "sector": "Information Technology", "industry": "Product Engineering", "cap": "Mid Cap"},
    "LTTS": {"name": "L&T Technology Services Ltd", "sector": "Information Technology", "industry": "Engineering & R&D", "cap": "Mid Cap"},
    "CYIENT": {"name": "Cyient Ltd", "sector": "Information Technology", "industry": "Engineering & Technology", "cap": "Small Cap"},
    "BSOFT": {"name": "Birlasoft Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Small Cap"},
    "SONATSOFTW": {"name": "Sonata Software Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Small Cap"},
    "ZENSARTECH": {"name": "Zensar Technologies Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Small Cap"},
    "HAPPSTMNDS": {"name": "Happiest Minds Technologies Ltd", "sector": "Information Technology", "industry": "Digital IT Solutions", "cap": "Small Cap"},
    "MASTEK": {"name": "Mastek Ltd", "sector": "Information Technology", "industry": "IT Services", "cap": "Small Cap"},
    "INTELLECT": {"name": "Intellect Design Arena Ltd", "sector": "Information Technology", "industry": "Fintech Products", "cap": "Small Cap"},
    "TATACOMM": {"name": "Tata Communications Ltd", "sector": "Information Technology", "industry": "Enterprise Telecom & Cloud", "cap": "Mid Cap"},
    "AFFLE": {"name": "Affle (India) Ltd", "sector": "Information Technology", "industry": "AdTech & Digital", "cap": "Small Cap"},
    "NAUKRI": {"name": "Info Edge (India) Ltd", "sector": "Information Technology", "industry": "Internet Software & Portals", "cap": "Large Cap"},
    "JUSTDIAL": {"name": "Just Dial Ltd", "sector": "Information Technology", "industry": "Search & Web Portals", "cap": "Small Cap"},
    "TANLA": {"name": "Tanla Platforms Ltd", "sector": "Information Technology", "industry": "CPaaS Cloud", "cap": "Small Cap"},
    "ROUTE": {"name": "Route Mobile Ltd", "sector": "Information Technology", "industry": "CPaaS Cloud", "cap": "Small Cap"},

    # Automobile & Auto Components
    "TATAMOTORS": {"name": "Tata Motors Ltd", "sector": "Automobile & Auto Parts", "industry": "Automobiles - 4 Wheelers", "cap": "Large Cap"},
    "MARUTI": {"name": "Maruti Suzuki India Ltd", "sector": "Automobile & Auto Parts", "industry": "Automobiles - Passenger Cars", "cap": "Large Cap"},
    "M&M": {"name": "Mahindra & Mahindra Ltd", "sector": "Automobile & Auto Parts", "industry": "Automobiles - Farm & SUVs", "cap": "Large Cap"},
    "BAJAJ-AUTO": {"name": "Bajaj Auto Ltd", "sector": "Automobile & Auto Parts", "industry": "Automobiles - 2&3 Wheelers", "cap": "Large Cap"},
    "EICHERMOT": {"name": "Eicher Motors Ltd", "sector": "Automobile & Auto Parts", "industry": "Automobiles - Royal Enfield", "cap": "Large Cap"},
    "TVSMOTOR": {"name": "TVS Motor Company Ltd", "sector": "Automobile & Auto Parts", "industry": "Automobiles - 2&3 Wheelers", "cap": "Large Cap"},
    "HEROMOTOCO": {"name": "Hero MotoCorp Ltd", "sector": "Automobile & Auto Parts", "industry": "Automobiles - 2 Wheelers", "cap": "Large Cap"},
    "BHARATFORG": {"name": "Bharat Forge Ltd", "sector": "Automobile & Auto Parts", "industry": "Forging & Auto Components", "cap": "Large Cap"},
    "MOTHERSON": {"name": "Samvardhana Motherson International", "sector": "Automobile & Auto Parts", "industry": "Auto Components", "cap": "Large Cap"},
    "BOSCHLTD": {"name": "Bosch Ltd", "sector": "Automobile & Auto Parts", "industry": "Auto Ancillary", "cap": "Large Cap"},
    "MRF": {"name": "MRF Ltd", "sector": "Automobile & Auto Parts", "industry": "Tyres & Rubber Products", "cap": "Large Cap"},
    "APOLLOTYRE": {"name": "Apollo Tyres Ltd", "sector": "Automobile & Auto Parts", "industry": "Tyres", "cap": "Mid Cap"},
    "BALKRISIND": {"name": "Balkrishna Industries Ltd", "sector": "Automobile & Auto Parts", "industry": "Off-Highway Tyres", "cap": "Large Cap"},
    "CEATLTD": {"name": "CEAT Ltd", "sector": "Automobile & Auto Parts", "industry": "Tyres", "cap": "Small Cap"},
    "JKTYRE": {"name": "JK Tyre & Industries Ltd", "sector": "Automobile & Auto Parts", "industry": "Tyres", "cap": "Small Cap"},
    "ASHOKLEY": {"name": "Ashok Leyland Ltd", "sector": "Automobile & Auto Parts", "industry": "Commercial Vehicles", "cap": "Large Cap"},
    "ESCORTS": {"name": "Escorts Kubota Ltd", "sector": "Automobile & Auto Parts", "industry": "Tractors & Agri Machinery", "cap": "Mid Cap"},
    "SONACOMS": {"name": "Sona BLW Precision Forgings", "sector": "Automobile & Auto Parts", "industry": "EV & Auto Components", "cap": "Mid Cap"},
    "UNOMINDA": {"name": "Uno Minda Ltd", "sector": "Automobile & Auto Parts", "industry": "Auto Components", "cap": "Mid Cap"},
    "ENDURANCE": {"name": "Endurance Technologies Ltd", "sector": "Automobile & Auto Parts", "industry": "Auto Components", "cap": "Mid Cap"},
    "CRAFTSMAN": {"name": "Craftsman Automation Ltd", "sector": "Automobile & Auto Parts", "industry": "Precision Components", "cap": "Small Cap"},
    "SUPRAJIT": {"name": "Suprajit Engineering Ltd", "sector": "Automobile & Auto Parts", "industry": "Automotive Cables", "cap": "Small Cap"},
    "EXIDEIND": {"name": "Exide Industries Ltd", "sector": "Automobile & Auto Parts", "industry": "Auto Batteries & EV", "cap": "Mid Cap"},
    "AMARAJABAT": {"name": "Amara Raja Energy & Mobility Ltd", "sector": "Automobile & Auto Parts", "industry": "Batteries & Storage", "cap": "Mid Cap"},

    # Pharmaceuticals & Healthcare
    "SUNPHARMA": {"name": "Sun Pharmaceutical Industries Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Large Cap"},
    "CIPLA": {"name": "Cipla Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Large Cap"},
    "DRREDDY": {"name": "Dr. Reddy's Laboratories Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Large Cap"},
    "DIVISLAB": {"name": "Divi's Laboratories Ltd", "sector": "Pharma & Healthcare", "industry": "Active Pharma Ingredients", "cap": "Large Cap"},
    "LUPIN": {"name": "Lupin Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Large Cap"},
    "ZYDUSLIFE": {"name": "Zydus Lifesciences Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Large Cap"},
    "TORNTPHARM": {"name": "Torrent Pharmaceuticals Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Large Cap"},
    "MANKIND": {"name": "Mankind Pharma Ltd", "sector": "Pharma & Healthcare", "industry": "Formulations & Healthcare", "cap": "Large Cap"},
    "ALKEM": {"name": "Alkem Laboratories Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Large Cap"},
    "AUROPHARMA": {"name": "Aurobindo Pharma Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Large Cap"},
    "BIOCON": {"name": "Biocon Ltd", "sector": "Pharma & Healthcare", "industry": "Biopharmaceuticals", "cap": "Mid Cap"},
    "APOLLOHOSP": {"name": "Apollo Hospitals Enterprise Ltd", "sector": "Pharma & Healthcare", "industry": "Hospitals & Healthcare", "cap": "Large Cap"},
    "MAXHEALTH": {"name": "Max Healthcare Institute Ltd", "sector": "Pharma & Healthcare", "industry": "Hospitals", "cap": "Large Cap"},
    "FORTIS": {"name": "Fortis Healthcare Ltd", "sector": "Pharma & Healthcare", "industry": "Hospitals", "cap": "Mid Cap"},
    "MEDANTA": {"name": "Global Health Ltd (Medanta)", "sector": "Pharma & Healthcare", "industry": "Hospitals", "cap": "Mid Cap"},
    "NH": {"name": "Narayana Hrudayalaya Ltd", "sector": "Pharma & Healthcare", "industry": "Hospitals", "cap": "Mid Cap"},
    "LALPATHLAB": {"name": "Dr. Lal PathLabs Ltd", "sector": "Pharma & Healthcare", "industry": "Diagnostics", "cap": "Mid Cap"},
    "METROPOLIS": {"name": "Metropolis Healthcare Ltd", "sector": "Pharma & Healthcare", "industry": "Diagnostics", "cap": "Small Cap"},
    "SYNGENE": {"name": "Syngene International Ltd", "sector": "Pharma & Healthcare", "industry": "CRO / Research", "cap": "Mid Cap"},
    "IPCALAB": {"name": "IPCA Laboratories Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Mid Cap"},
    "GLENMARK": {"name": "Glenmark Pharmaceuticals Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Mid Cap"},
    "NATCOPHARM": {"name": "Natco Pharma Ltd", "sector": "Pharma & Healthcare", "industry": "Specialty Pharma", "cap": "Mid Cap"},
    "AJANTPHARM": {"name": "Ajanta Pharma Ltd", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Mid Cap"},
    "JBCHEPHARM": {"name": "J.B. Chemicals & Pharmaceuticals", "sector": "Pharma & Healthcare", "industry": "Pharmaceuticals", "cap": "Mid Cap"},
    "GRANULES": {"name": "Granules India Ltd", "sector": "Pharma & Healthcare", "industry": "APIs & Formulations", "cap": "Small Cap"},
    "LAURUSLABS": {"name": "Laurus Labs Ltd", "sector": "Pharma & Healthcare", "industry": "APIs & Synthesis", "cap": "Mid Cap"},
    "GLAND": {"name": "Gland Pharma Ltd", "sector": "Pharma & Healthcare", "industry": "Injectables", "cap": "Mid Cap"},

    # Metals & Mining
    "TATASTEEL": {"name": "Tata Steel Ltd", "sector": "Metals & Mining", "industry": "Iron & Steel", "cap": "Large Cap"},
    "JSWSTEEL": {"name": "JSW Steel Ltd", "sector": "Metals & Mining", "industry": "Iron & Steel", "cap": "Large Cap"},
    "HINDALCO": {"name": "Hindalco Industries Ltd", "sector": "Metals & Mining", "industry": "Aluminium & Copper", "cap": "Large Cap"},
    "JINDALSTEL": {"name": "Jindal Steel & Power Ltd", "sector": "Metals & Mining", "industry": "Iron & Steel", "cap": "Large Cap"},
    "VEDL": {"name": "Vedanta Ltd", "sector": "Metals & Mining", "industry": "Diversified Metals & Mining", "cap": "Large Cap"},
    "NMDC": {"name": "NMDC Ltd", "sector": "Metals & Mining", "industry": "Iron Ore Mining", "cap": "Large Cap"},
    "SAIL": {"name": "Steel Authority of India Ltd", "sector": "Metals & Mining", "industry": "Iron & Steel", "cap": "Mid Cap"},
    "NATIONALUM": {"name": "National Aluminium Co Ltd", "sector": "Metals & Mining", "industry": "Aluminium", "cap": "Mid Cap"},
    "HINDZINC": {"name": "Hindustan Zinc Ltd", "sector": "Metals & Mining", "industry": "Zinc & Lead", "cap": "Large Cap"},
    "APLAPOLLO": {"name": "APL Apollo Tubes Ltd", "sector": "Metals & Mining", "industry": "Structural Steel Tubes", "cap": "Mid Cap"},
    "JSL": {"name": "Jindal Stainless Ltd", "sector": "Metals & Mining", "industry": "Stainless Steel", "cap": "Mid Cap"},
    "RATNAMANI": {"name": "Ratnamani Metals & Tubes Ltd", "sector": "Metals & Mining", "industry": "Pipes & Tubes", "cap": "Mid Cap"},
    "WELCORP": {"name": "Welspun Corp Ltd", "sector": "Metals & Mining", "industry": "Steel Pipes", "cap": "Small Cap"},
    "KIRLOSENG": {"name": "Kirloskar Oil Engines Ltd", "sector": "Metals & Mining", "industry": "Castings & Engines", "cap": "Small Cap"},

    # Oil, Gas & Energy
    "RELIANCE": {"name": "Reliance Industries Ltd", "sector": "Oil, Gas & Energy", "industry": "Oil & Gas / Retail / Telecom", "cap": "Large Cap"},
    "ONGC": {"name": "Oil & Natural Gas Corporation Ltd", "sector": "Oil, Gas & Energy", "industry": "Oil Exploration & Production", "cap": "Large Cap"},
    "COALINDIA": {"name": "Coal India Ltd", "sector": "Oil, Gas & Energy", "industry": "Coal Mining", "cap": "Large Cap"},
    "BPCL": {"name": "Bharat Petroleum Corporation Ltd", "sector": "Oil, Gas & Energy", "industry": "Oil Refining & Marketing", "cap": "Large Cap"},
    "IOC": {"name": "Indian Oil Corporation Ltd", "sector": "Oil, Gas & Energy", "industry": "Oil Refining & Marketing", "cap": "Large Cap"},
    "HPCL": {"name": "Hindustan Petroleum Corporation Ltd", "sector": "Oil, Gas & Energy", "industry": "Oil Refining & Marketing", "cap": "Mid Cap"},
    "GAIL": {"name": "GAIL (India) Ltd", "sector": "Oil, Gas & Energy", "industry": "Natural Gas Transmission", "cap": "Large Cap"},
    "PETRONET": {"name": "Petronet LNG Ltd", "sector": "Oil, Gas & Energy", "industry": "LNG Terminal", "cap": "Mid Cap"},
    "OIL": {"name": "Oil India Ltd", "sector": "Oil, Gas & Energy", "industry": "Oil Exploration & Production", "cap": "Mid Cap"},
    "IGL": {"name": "Indraprastha Gas Ltd", "sector": "Oil, Gas & Energy", "industry": "City Gas Distribution", "cap": "Mid Cap"},
    "MGL": {"name": "Mahanagar Gas Ltd", "sector": "Oil, Gas & Energy", "industry": "City Gas Distribution", "cap": "Small Cap"},
    "GUJGASLTD": {"name": "Gujarat Gas Ltd", "sector": "Oil, Gas & Energy", "industry": "City Gas Distribution", "cap": "Mid Cap"},
    "ATGL": {"name": "Adani Total Gas Ltd", "sector": "Oil, Gas & Energy", "industry": "City Gas Distribution", "cap": "Large Cap"},

    # Power & Renewables
    "NTPC": {"name": "NTPC Ltd", "sector": "Power & Renewables", "industry": "Thermal & Clean Power", "cap": "Large Cap"},
    "POWERGRID": {"name": "Power Grid Corporation of India", "sector": "Power & Renewables", "industry": "Power Transmission", "cap": "Large Cap"},
    "TATAPOWER": {"name": "Tata Power Company Ltd", "sector": "Power & Renewables", "industry": "Power Generation & Distribution", "cap": "Large Cap"},
    "ADANIGREEN": {"name": "Adani Green Energy Ltd", "sector": "Power & Renewables", "industry": "Renewable Energy", "cap": "Large Cap"},
    "ADANIPOWER": {"name": "Adani Power Ltd", "sector": "Power & Renewables", "industry": "Thermal Power", "cap": "Large Cap"},
    "NHPC": {"name": "NHPC Ltd", "sector": "Power & Renewables", "industry": "Hydroelectric Power", "cap": "Large Cap"},
    "SJVN": {"name": "SJVN Ltd", "sector": "Power & Renewables", "industry": "Hydro & Solar Power", "cap": "Mid Cap"},
    "JSWENERGY": {"name": "JSW Energy Ltd", "sector": "Power & Renewables", "industry": "Power Generation", "cap": "Large Cap"},
    "SUZLON": {"name": "Suzlon Energy Ltd", "sector": "Power & Renewables", "industry": "Wind Energy Equipment", "cap": "Large Cap"},
    "TORNTPOWER": {"name": "Torrent Power Ltd", "sector": "Power & Renewables", "industry": "Power Generation & Distribution", "cap": "Large Cap"},
    "CESC": {"name": "CESC Ltd", "sector": "Power & Renewables", "industry": "Power Distribution", "cap": "Small Cap"},
    "IREDA": {"name": "Indian Renewable Energy Development Agency", "sector": "Power & Renewables", "industry": "Green Energy Financing", "cap": "Large Cap"},
    "IEX": {"name": "Indian Energy Exchange Ltd", "sector": "Power & Renewables", "industry": "Electricity Trading Exchange", "cap": "Small Cap"},

    # Capital Goods, Engineering & Defense
    "LT": {"name": "Larsen & Toubro Ltd", "sector": "Capital Goods & Defense", "industry": "EPC & Infrastructure", "cap": "Large Cap"},
    "HAL": {"name": "Hindustan Aeronautics Ltd", "sector": "Capital Goods & Defense", "industry": "Aerospace & Defense", "cap": "Large Cap"},
    "BEL": {"name": "Bharat Electronics Ltd", "sector": "Capital Goods & Defense", "industry": "Defense Electronics", "cap": "Large Cap"},
    "SIEMENS": {"name": "Siemens Ltd", "sector": "Capital Goods & Defense", "industry": "Industrial Automation & Power", "cap": "Large Cap"},
    "ABB": {"name": "ABB India Ltd", "sector": "Capital Goods & Defense", "industry": "Heavy Electrical Equipment", "cap": "Large Cap"},
    "BHEL": {"name": "Bharat Heavy Electricals Ltd", "sector": "Capital Goods & Defense", "industry": "Power Plant Equipment", "cap": "Large Cap"},
    "CUMMINSIND": {"name": "Cummins India Ltd", "sector": "Capital Goods & Defense", "industry": "Diesel Engines & Generators", "cap": "Large Cap"},
    "POLYCAB": {"name": "Polycab India Ltd", "sector": "Capital Goods & Defense", "industry": "Cables & Wires", "cap": "Large Cap"},
    "KEI": {"name": "KEI Industries Ltd", "sector": "Capital Goods & Defense", "industry": "Power & Instrumentation Cables", "cap": "Mid Cap"},
    "HAVELLS": {"name": "Havells India Ltd", "sector": "Capital Goods & Defense", "industry": "Consumer Electricals & Switchgears", "cap": "Large Cap"},
    "CGPOWER": {"name": "CG Power and Industrial Solutions", "sector": "Capital Goods & Defense", "industry": "Electrical Motors & Transformers", "cap": "Large Cap"},
    "AIAENG": {"name": "AIA Engineering Ltd", "sector": "Capital Goods & Defense", "industry": "Grinding Media & Castings", "cap": "Mid Cap"},
    "THERMAX": {"name": "Thermax Ltd", "sector": "Capital Goods & Defense", "industry": "Energy & Environment Solutions", "cap": "Mid Cap"},
    "VOLTAS": {"name": "Voltas Ltd", "sector": "Capital Goods & Defense", "industry": "ACs & Commercial Refrigeration", "cap": "Large Cap"},
    "BLUESTARCO": {"name": "Blue Star Ltd", "sector": "Capital Goods & Defense", "industry": "Air Conditioning & Projects", "cap": "Mid Cap"},
    "DIXON": {"name": "Dixon Technologies (India) Ltd", "sector": "Capital Goods & Defense", "industry": "Electronics Manufacturing (EMS)", "cap": "Large Cap"},
    "KAYNES": {"name": "Kaynes Technology India Ltd", "sector": "Capital Goods & Defense", "industry": "Integrated Electronics / EMS", "cap": "Mid Cap"},
    "MAZDOCK": {"name": "Mazagon Dock Shipbuilders Ltd", "sector": "Capital Goods & Defense", "industry": "Defense Warships & Submarines", "cap": "Large Cap"},
    "COCHINSHIP": {"name": "Cochin Shipyard Ltd", "sector": "Capital Goods & Defense", "industry": "Shipbuilding & Marine Repair", "cap": "Mid Cap"},
    "GRSE": {"name": "Garden Reach Shipbuilders & Engineers", "sector": "Capital Goods & Defense", "industry": "Defense Warships", "cap": "Mid Cap"},
    "BDL": {"name": "Bharat Dynamics Ltd", "sector": "Capital Goods & Defense", "industry": "Missiles & Ammunition", "cap": "Mid Cap"},
    "DATA-PATT": {"name": "Data Patterns (India) Ltd", "sector": "Capital Goods & Defense", "industry": "Defense & Aerospace Electronics", "cap": "Small Cap"},
    "MTARTECH": {"name": "MTAR Technologies Ltd", "sector": "Capital Goods & Defense", "industry": "Precision Space & Defense Parts", "cap": "Small Cap"},
    "PARAS": {"name": "Paras Defence and Space Technologies", "sector": "Capital Goods & Defense", "industry": "Defense Optics & Space", "cap": "Small Cap"},
    "ASTRAL": {"name": "Astral Ltd", "sector": "Capital Goods & Defense", "industry": "Pipes & Fittings", "cap": "Large Cap"},
    "SUPREMEIND": {"name": "Supreme Industries Ltd", "sector": "Capital Goods & Defense", "industry": "Plastic Piping Products", "cap": "Mid Cap"},
    "FINPIPE": {"name": "Finolex Industries Ltd", "sector": "Capital Goods & Defense", "industry": "PVC Pipes", "cap": "Small Cap"},

    # FMCG & Consumer Staples
    "ITC": {"name": "ITC Ltd", "sector": "FMCG & Staples", "industry": "Cigarettes, FMCG & Agri", "cap": "Large Cap"},
    "HINDUNILVR": {"name": "Hindustan Unilever Ltd", "sector": "FMCG & Staples", "industry": "Personal Care & Homecare", "cap": "Large Cap"},
    "NESTLEIND": {"name": "Nestle India Ltd", "sector": "FMCG & Staples", "industry": "Packaged Food", "cap": "Large Cap"},
    "BRITANNIA": {"name": "Britannia Industries Ltd", "sector": "FMCG & Staples", "industry": "Biscuits & Bakery", "cap": "Large Cap"},
    "TATACONSUM": {"name": "Tata Consumer Products Ltd", "sector": "FMCG & Staples", "industry": "Tea, Coffee & Foods", "cap": "Large Cap"},
    "VBL": {"name": "Varun Beverages Ltd", "sector": "FMCG & Staples", "industry": "Beverages / Pepsi Bottling", "cap": "Large Cap"},
    "DABUR": {"name": "Dabur India Ltd", "sector": "FMCG & Staples", "industry": "Ayurveda & Personal Care", "cap": "Large Cap"},
    "MARICO": {"name": "Marico Ltd", "sector": "FMCG & Staples", "industry": "Hair Oils & Edible Oils", "cap": "Large Cap"},
    "GODREJCP": {"name": "Godrej Consumer Products Ltd", "sector": "FMCG & Staples", "industry": "Personal & Home Care", "cap": "Large Cap"},
    "COLPAL": {"name": "Colgate-Palmolive (India) Ltd", "sector": "FMCG & Staples", "industry": "Oral Care", "cap": "Large Cap"},
    "PGHH": {"name": "Procter & Gamble Hygiene and Health", "sector": "FMCG & Staples", "industry": "Feminine & Healthcare", "cap": "Mid Cap"},
    "EMAMILTD": {"name": "Emami Ltd", "sector": "FMCG & Staples", "industry": "Ayurvedic Personal Care", "cap": "Mid Cap"},
    "JYOTHYLAB": {"name": "Jyothy Labs Ltd", "sector": "FMCG & Staples", "industry": "Fabric & Dish Care", "cap": "Small Cap"},
    "BIKAJI": {"name": "Bikaji Foods International Ltd", "sector": "FMCG & Staples", "industry": "Sweets & Savouries", "cap": "Small Cap"},
    "AWL": {"name": "Adani Wilmar Ltd", "sector": "FMCG & Staples", "industry": "Edible Oils & Foods", "cap": "Mid Cap"},
    "PATANJALI": {"name": "Patanjali Foods Ltd", "sector": "FMCG & Staples", "industry": "Edible Oils & FMCG", "cap": "Mid Cap"},

    # Consumer Discretionary & Retail
    "TITAN": {"name": "Titan Company Ltd", "sector": "Consumer Discretionary", "industry": "Jewellery & Watches", "cap": "Large Cap"},
    "TRENT": {"name": "Trent Ltd", "sector": "Consumer Discretionary", "industry": "Apparel & Retail (Zudio/Westside)", "cap": "Large Cap"},
    "DMART": {"name": "Avenue Supermarts Ltd (DMart)", "sector": "Consumer Discretionary", "industry": "Hypermarkets & Supermarkets", "cap": "Large Cap"},
    "ZOMATO": {"name": "Zomato Ltd", "sector": "Consumer Discretionary", "industry": "Food Delivery & Quick Commerce", "cap": "Large Cap"},
    "NYKAA": {"name": "FSN E-Commerce Ventures (Nykaa)", "sector": "Consumer Discretionary", "industry": "Beauty & Fashion E-Commerce", "cap": "Mid Cap"},
    "KALYANKJIL": {"name": "Kalyan Jewellers India Ltd", "sector": "Consumer Discretionary", "industry": "Jewellery", "cap": "Large Cap"},
    "SENCO": {"name": "Senco Gold Ltd", "sector": "Consumer Discretionary", "industry": "Jewellery", "cap": "Small Cap"},
    "PAGEIND": {"name": "Page Industries Ltd (Jockey)", "sector": "Consumer Discretionary", "industry": "Apparel & Innerwear", "cap": "Large Cap"},
    "VEDANTFASH": {"name": "Vedant Fashions Ltd (Manyavar)", "sector": "Consumer Discretionary", "industry": "Celebration Wear", "cap": "Mid Cap"},
    "ABFRL": {"name": "Aditya Birla Fashion and Retail", "sector": "Consumer Discretionary", "industry": "Branded Apparel", "cap": "Mid Cap"},
    "BATAINDIA": {"name": "Bata India Ltd", "sector": "Consumer Discretionary", "industry": "Footwear", "cap": "Mid Cap"},
    "RELAXO": {"name": "Relaxo Footwears Ltd", "sector": "Consumer Discretionary", "industry": "Footwear", "cap": "Mid Cap"},
    "CAMPUS": {"name": "Campus Activewear Ltd", "sector": "Consumer Discretionary", "industry": "Sports Footwear", "cap": "Small Cap"},
    "JUBLFOOD": {"name": "Jubilant FoodWorks Ltd (Domino's)", "sector": "Consumer Discretionary", "industry": "Quick Service Restaurants", "cap": "Mid Cap"},
    "DEVYANI": {"name": "Devyani International Ltd (KFC)", "sector": "Consumer Discretionary", "industry": "Quick Service Restaurants", "cap": "Mid Cap"},
    "WESTLIFE": {"name": "Westlife Foodworld Ltd (McDonald's)", "sector": "Consumer Discretionary", "industry": "Quick Service Restaurants", "cap": "Small Cap"},
    "SAPPHIRE": {"name": "Sapphire Foods India Ltd", "sector": "Consumer Discretionary", "industry": "Quick Service Restaurants", "cap": "Small Cap"},
    "PVRINOX": {"name": "PVR INOX Ltd", "sector": "Consumer Discretionary", "industry": "Film Exhibition / Multiplex", "cap": "Small Cap"},
    "INDHOTEL": {"name": "The Indian Hotels Company Ltd (Taj)", "sector": "Consumer Discretionary", "industry": "Hotels & Hospitality", "cap": "Large Cap"},
    "EIHOTEL": {"name": "EIH Ltd (Oberoi Hotels)", "sector": "Consumer Discretionary", "industry": "Hotels & Resorts", "cap": "Mid Cap"},
    "CHALET": {"name": "Chalet Hotels Ltd", "sector": "Consumer Discretionary", "industry": "Hotels", "cap": "Small Cap"},
    "LEMONONTREE": {"name": "Lemon Tree Hotels Ltd", "sector": "Consumer Discretionary", "industry": "Mid-Scale Hotels", "cap": "Small Cap"},

    # Chemicals, Petrochemicals & Fertilizers
    "PIDILITIND": {"name": "Pidilite Industries Ltd (Fevicol)", "sector": "Chemicals & Agri", "industry": "Adhesives & Sealants", "cap": "Large Cap"},
    "SRF": {"name": "SRF Ltd", "sector": "Chemicals & Agri", "industry": "Specialty Chemicals & Fluorochemicals", "cap": "Large Cap"},
    "DEEPAKNTR": {"name": "Deepak Nitrite Ltd", "sector": "Chemicals & Agri", "industry": "Phenolics & Basic Chemicals", "cap": "Mid Cap"},
    "TATACHEM": {"name": "Tata Chemicals Ltd", "sector": "Chemicals & Agri", "industry": "Soda Ash & Agri", "cap": "Mid Cap"},
    "FLUOROCHEM": {"name": "Gujarat Fluorochemicals Ltd", "sector": "Chemicals & Agri", "industry": "Fluoropolymers & Chemicals", "cap": "Mid Cap"},
    "AARTIIND": {"name": "Aarti Industries Ltd", "sector": "Chemicals & Agri", "industry": "Benzene Derivatives", "cap": "Mid Cap"},
    "PIIND": {"name": "PI Industries Ltd", "sector": "Chemicals & Agri", "industry": "Agrochemicals & CSM", "cap": "Large Cap"},
    "UPL": {"name": "UPL Ltd", "sector": "Chemicals & Agri", "industry": "Crop Protection Solutions", "cap": "Mid Cap"},
    "COROMANDEL": {"name": "Coromandel International Ltd", "sector": "Chemicals & Agri", "industry": "Fertilizers & Nutrients", "cap": "Large Cap"},
    "CHAMBLFERT": {"name": "Chambal Fertilisers & Chemicals", "sector": "Chemicals & Agri", "industry": "Fertilizers", "cap": "Small Cap"},
    "GNFC": {"name": "Gujarat Narmada Valley Fertilizers", "sector": "Chemicals & Agri", "industry": "Fertilizers & Chemicals", "cap": "Small Cap"},
    "GSFC": {"name": "Gujarat State Fertilizers & Chemicals", "sector": "Chemicals & Agri", "industry": "Fertilizers", "cap": "Small Cap"},
    "FACT": {"name": "Fertilisers & Chemicals Travancore", "sector": "Chemicals & Agri", "industry": "Fertilizers", "cap": "Mid Cap"},
    "ATUL": {"name": "Atul Ltd", "sector": "Chemicals & Agri", "industry": "Specialty Chemicals", "cap": "Mid Cap"},
    "VINATIORGA": {"name": "Vinati Organics Ltd", "sector": "Chemicals & Agri", "industry": "Specialty Monomers", "cap": "Mid Cap"},
    "NAVINFLUOR": {"name": "Navin Fluorine International Ltd", "sector": "Chemicals & Agri", "industry": "Fluorochemicals", "cap": "Mid Cap"},
    "FINEORG": {"name": "Fine Organic Industries Ltd", "sector": "Chemicals & Agri", "industry": "Oleochemical Additives", "cap": "Mid Cap"},
    "CLEAN": {"name": "Clean Science and Technology Ltd", "sector": "Chemicals & Agri", "industry": "Eco-friendly Chemicals", "cap": "Mid Cap"},

    # Realty, Housing & Infrastructure
    "DLF": {"name": "DLF Ltd", "sector": "Realty & Infrastructure", "industry": "Real Estate Development", "cap": "Large Cap"},
    "GODREJPROP": {"name": "Godrej Properties Ltd", "sector": "Realty & Infrastructure", "industry": "Residential Real Estate", "cap": "Large Cap"},
    "LODHA": {"name": "Macrotech Developers Ltd (Lodha)", "sector": "Realty & Infrastructure", "industry": "Real Estate", "cap": "Large Cap"},
    "OBEROIRLTY": {"name": "Oberoi Realty Ltd", "sector": "Realty & Infrastructure", "industry": "Premium Real Estate", "cap": "Large Cap"},
    "PRESTIGE": {"name": "Prestige Estates Projects Ltd", "sector": "Realty & Infrastructure", "industry": "Real Estate Development", "cap": "Large Cap"},
    "PHOENIXLTD": {"name": "The Phoenix Mills Ltd", "sector": "Realty & Infrastructure", "industry": "Malls & Retail Real Estate", "cap": "Large Cap"},
    "BRIGADE": {"name": "Brigade Enterprises Ltd", "sector": "Realty & Infrastructure", "industry": "Real Estate", "cap": "Mid Cap"},
    "SOBHA": {"name": "Sobha Ltd", "sector": "Realty & Infrastructure", "industry": "Residential Construction", "cap": "Small Cap"},
    "SUNTECK": {"name": "Sunteck Realty Ltd", "sector": "Realty & Infrastructure", "industry": "Real Estate", "cap": "Small Cap"},
    "NBCC": {"name": "NBCC (India) Ltd", "sector": "Realty & Infrastructure", "industry": "Project Management & Civil Works", "cap": "Mid Cap"},
    "IRB": {"name": "IRB Infrastructure Developers Ltd", "sector": "Realty & Infrastructure", "industry": "Highways & Toll Roads", "cap": "Mid Cap"},
    "GMRINFRA": {"name": "GMR Airports Infrastructure Ltd", "sector": "Realty & Infrastructure", "industry": "Airport Operations", "cap": "Large Cap"},
    "ADANIENT": {"name": "Adani Enterprises Ltd", "sector": "Realty & Infrastructure", "industry": "Infrastructure Incubator & Mining", "cap": "Large Cap"},
    "ADANIPORTS": {"name": "Adani Ports and Special Economic Zone", "sector": "Realty & Infrastructure", "industry": "Port Operations & SEZ", "cap": "Large Cap"},

    # Telecom, Media & Entertainment
    "BHARTIARTL": {"name": "Bharti Airtel Ltd", "sector": "Telecom & Media", "industry": "Telecom Services", "cap": "Large Cap"},
    "IDEA": {"name": "Vodafone Idea Ltd", "sector": "Telecom & Media", "industry": "Telecom Services", "cap": "Mid Cap"},
    "INDUSTOWER": {"name": "Indus Towers Ltd", "sector": "Telecom & Media", "industry": "Telecom Infrastructure / Towers", "cap": "Large Cap"},
    "TATACOMM": {"name": "Tata Communications Ltd", "sector": "Telecom & Media", "industry": "Cloud & Data Telecom", "cap": "Mid Cap"},
    "ZEEL": {"name": "Zee Entertainment Enterprises Ltd", "sector": "Telecom & Media", "industry": "Broadcast Television & Media", "cap": "Small Cap"},
    "SUNTV": {"name": "Sun TV Network Ltd", "sector": "Telecom & Media", "industry": "Television & Entertainment", "cap": "Small Cap"},
    "HATHWAY": {"name": "Hathway Cable & Datacom Ltd", "sector": "Telecom & Media", "industry": "Cable & Broadband", "cap": "Small Cap"},
    "DEN": {"name": "DEN Networks Ltd", "sector": "Telecom & Media", "industry": "Cable Networks", "cap": "Small Cap"},

    # Logistics, Transport & Aviation
    "CONCOR": {"name": "Container Corporation of India", "sector": "Logistics & Shipping", "industry": "Container Freight & Rails", "cap": "Large Cap"},
    "DELHIVERY": {"name": "Delhivery Ltd", "sector": "Logistics & Shipping", "industry": "E-Commerce Logistics & Express", "cap": "Mid Cap"},
    "BLUEDART": {"name": "Blue Dart Express Ltd", "sector": "Logistics & Shipping", "industry": "Air Express Logistics", "cap": "Small Cap"},
    "MAHLOG": {"name": "Mahindra Logistics Ltd", "sector": "Logistics & Shipping", "industry": "3PL Supply Chain Logistics", "cap": "Small Cap"},
    "TCI": {"name": "Transport Corporation of India Ltd", "sector": "Logistics & Shipping", "industry": "Integrated Logistics", "cap": "Small Cap"},
    "INDIGO": {"name": "InterGlobe Aviation Ltd (IndiGo)", "sector": "Logistics & Shipping", "industry": "Airlines / Aviation", "cap": "Large Cap"},
    "SPICEJET": {"name": "SpiceJet Ltd", "sector": "Logistics & Shipping", "industry": "Airlines", "cap": "Small Cap"},
    "SCI": {"name": "Shipping Corporation of India Ltd", "sector": "Logistics & Shipping", "industry": "Maritime Shipping", "cap": "Small Cap"},
    "GEPP": {"name": "Great Eastern Shipping Co Ltd", "sector": "Logistics & Shipping", "industry": "Ocean Shipping", "cap": "Small Cap"},

    # Cement & Building Materials
    "ULTRACEMCO": {"name": "UltraTech Cement Ltd", "sector": "Cement & Building Materials", "industry": "Cement & Ready Mix", "cap": "Large Cap"},
    "GRASIM": {"name": "Grasim Industries Ltd", "sector": "Cement & Building Materials", "industry": "Viscose Staple & Cement", "cap": "Large Cap"},
    "AMBUJACEM": {"name": "Ambuja Cements Ltd", "sector": "Cement & Building Materials", "industry": "Cement", "cap": "Large Cap"},
    "ACC": {"name": "ACC Ltd", "sector": "Cement & Building Materials", "industry": "Cement", "cap": "Mid Cap"},
    "SHREECEM": {"name": "Shree Cement Ltd", "sector": "Cement & Building Materials", "industry": "Cement", "cap": "Large Cap"},
    "DALBHARAT": {"name": "Dalmia Bharat Ltd", "sector": "Cement & Building Materials", "industry": "Cement", "cap": "Mid Cap"},
    "JKCEMENT": {"name": "JK Cement Ltd", "sector": "Cement & Building Materials", "industry": "Grey & White Cement", "cap": "Mid Cap"},
    "RAMCOCEM": {"name": "The Ramco Cements Ltd", "sector": "Cement & Building Materials", "industry": "Cement", "cap": "Small Cap"},
    "BIRLACORPN": {"name": "Birla Corporation Ltd", "sector": "Cement & Building Materials", "industry": "Cement & Jute", "cap": "Small Cap"},
    "HEIDELBERG": {"name": "HeidelbergCement India Ltd", "sector": "Cement & Building Materials", "industry": "Cement", "cap": "Small Cap"},
    "KAJARIACER": {"name": "Kajaria Ceramics Ltd", "sector": "Cement & Building Materials", "industry": "Ceramic & Vitrified Tiles", "cap": "Small Cap"},
    "CERA": {"name": "Cera Sanitaryware Ltd", "sector": "Cement & Building Materials", "industry": "Sanitaryware & Faucets", "cap": "Small Cap"},
    "CENTURYPLY": {"name": "Century Plyboards (India) Ltd", "sector": "Cement & Building Materials", "industry": "Plywood & Laminates", "cap": "Small Cap"},
    "GREENPANEL": {"name": "Greenpanel Industries Ltd", "sector": "Cement & Building Materials", "industry": "MDF & Wood Panels", "cap": "Small Cap"},
    "BERGEPAINT": {"name": "Berger Paints India Ltd", "sector": "Cement & Building Materials", "industry": "Paints & Coatings", "cap": "Large Cap"},
    "ASIANPAINT": {"name": "Asian Paints Ltd", "sector": "Cement & Building Materials", "industry": "Paints & Home Decor", "cap": "Large Cap"},
    "KANSAINER": {"name": "Kansai Nerolac Paints Ltd", "sector": "Cement & Building Materials", "industry": "Industrial & Auto Paints", "cap": "Small Cap"},
    "INDIGOPNTS": {"name": "Indigo Paints Ltd", "sector": "Cement & Building Materials", "industry": "Decorative Paints", "cap": "Small Cap"},

    # Textiles, Apparel & Paper
    "PAGEIND": {"name": "Page Industries Ltd", "sector": "Textiles & Paper", "industry": "Apparel", "cap": "Large Cap"},
    "KPRMILL": {"name": "K.P.R. Mill Ltd", "sector": "Textiles & Paper", "industry": "Yarn & Garments", "cap": "Mid Cap"},
    "TRIDENT": {"name": "Trident Ltd", "sector": "Textiles & Paper", "industry": "Home Textiles & Paper", "cap": "Small Cap"},
    "WELSPUNLIV": {"name": "Welspun Living Ltd", "sector": "Textiles & Paper", "industry": "Home Textiles", "cap": "Small Cap"},
    "RAYMOND": {"name": "Raymond Ltd", "sector": "Textiles & Paper", "industry": "Fabrics & Lifestyle", "cap": "Small Cap"},
    "ALOKINDS": {"name": "Alok Industries Ltd", "sector": "Textiles & Paper", "industry": "Integrated Textiles", "cap": "Small Cap"},
    "CENTURYTEX": {"name": "Century Textiles and Industries", "sector": "Textiles & Paper", "industry": "Paper & Real Estate", "cap": "Mid Cap"},
    "JKPAPER": {"name": "JK Paper Ltd", "sector": "Textiles & Paper", "industry": "Paper & Packaging", "cap": "Small Cap"},
    "WESTCOAST": {"name": "West Coast Paper Mills Ltd", "sector": "Textiles & Paper", "industry": "Paper", "cap": "Small Cap"},
}

import json
from pathlib import Path

_NIFTY_JSON_PATH = Path(__file__).parent / "nifty500.json"
OFFICIAL_NIFTY_500: list[dict] = []
if _NIFTY_JSON_PATH.exists():
    try:
        with open(_NIFTY_JSON_PATH, "r", encoding="utf-8") as _f:
            OFFICIAL_NIFTY_500 = json.load(_f)
    except Exception:
        pass

OFFICIAL_NIFTY_SYMBOLS: Set[str] = {item["symbol"].upper() for item in OFFICIAL_NIFTY_500 if "symbol" in item}
NSE_500_SYMBOLS: Set[str] = set(NSE_500_COMPANIES.keys()) | OFFICIAL_NIFTY_SYMBOLS

ALL_SECTORS: Tuple[str, ...] = (
    "Banking & Financials",
    "Information Technology",
    "Automobile & Auto Parts",
    "Pharma & Healthcare",
    "Metals & Mining",
    "Oil, Gas & Energy",
    "Power & Renewables",
    "Capital Goods & Defense",
    "FMCG & Staples",
    "Consumer Discretionary",
    "Chemicals & Agri",
    "Realty & Infrastructure",
    "Cement & Building Materials",
    "Telecom & Media",
    "Logistics & Shipping",
    "Textiles & Paper",
    "Diversified & Others",
)


def get_stock_sector(symbol: str, company_name: str = "") -> Tuple[str, str, str, bool]:
    """
    Returns (Sector, Industry, McapCategory, is_nse500) for any stock symbol.
    Uses exact curated Nifty 500 mapping first, then intelligent heuristics
    for other NSE equity shares.
    """
    sym = (symbol or "").upper().strip()
    if sym in NSE_500_COMPANIES:
        info = NSE_500_COMPANIES[sym]
        return info["sector"], info["industry"], info["cap"], True

    name = (company_name or "").upper()

    # Intelligent fallback heuristics based on company name and ticker
    if any(k in name for k in ("BANK", "FINANC", "CAPITAL", "INVEST", "LEASING", "HOLDING", "CREDIT", "MUTUAL", "SECURIT")):
        return "Banking & Financials", "Financial Services", "Small Cap", False

    if any(k in name for k in ("TECHNOLOG", "INFOTECH", "SOFTWARE", "SYSTEMS", "DIGITAL", "SOLUTION", "DATA")):
        return "Information Technology", "IT & Software", "Small Cap", False

    if any(k in name for k in ("PHARMA", "LABORATOR", "HEALTH", "DRUG", "BIO", "CLINIC", "HOSPITAL", "MEDIC")):
        return "Pharma & Healthcare", "Pharmaceuticals", "Small Cap", False

    if any(k in name for k in ("STEEL", "METAL", "MINING", "IRON", "ALLOY", "ALUMIN", "COPPER", "ZINC", "MINERAL")):
        return "Metals & Mining", "Metals & Mining", "Small Cap", False

    if any(k in name for k in ("POWER", "ENERGY", "SOLAR", "WIND", "ELECTRIC", "HYDRO", "RENEWABLE")):
        return "Power & Renewables", "Power & Energy", "Small Cap", False

    if any(k in name for k in ("OIL", "GAS", "PETRO", "REFINER", "LUBRICANT")):
        return "Oil, Gas & Energy", "Oil & Gas", "Small Cap", False

    if any(k in name for k in ("AUTO", "MOTOR", "TYRE", "WHEEL", "GEAR", "ENGINE")):
        return "Automobile & Auto Parts", "Automotive", "Small Cap", False

    if any(k in name for k in ("CHEMICAL", "FERTILIZ", "AGRO", "PEST", "POLYMER", "ORGANIC", "SPECIALT")):
        return "Chemicals & Agri", "Chemicals", "Small Cap", False

    if any(k in name for k in ("INFRA", "CONSTRUCT", "REALTY", "HOUSING", "BUILD", "DEVELOPER", "PROJECT")):
        return "Realty & Infrastructure", "Real Estate & Infra", "Small Cap", False

    if any(k in name for k in ("CEMENT", "CERAMIC", "TILES", "PIPE", "PAINT", "PLYWOOD", "MARBLE")):
        return "Cement & Building Materials", "Building Materials", "Small Cap", False

    if any(k in name for k in ("FOOD", "BEVERAG", "SUGAR", "CONSUMER", "DAIRY", "BREWER", "DISTILLER", "TEA", "COFFEE")):
        return "FMCG & Staples", "FMCG", "Small Cap", False

    if any(k in name for k in ("RETAIL", "HOTEL", "RESORT", "ENTERTAIN", "JEWELLER", "FASHION", "TEXTILE", "SPINNING", "YARN")):
        return "Consumer Discretionary", "Consumer Discretionary", "Small Cap", False

    if any(k in name for k in ("LOGISTIC", "SHIPPING", "TRANSPORT", "PORT", "FREIGHT", "AIRWAY", "AVIAT")):
        return "Logistics & Shipping", "Logistics & Shipping", "Small Cap", False

    if any(k in name for k in ("TELECOM", "MEDIA", "NETWORK", "BROADCAST", "CABLE", "COMMUNICAT")):
        return "Telecom & Media", "Telecom & Media", "Small Cap", False

    if any(k in name for k in ("ENGINEER", "ELECTRICAL", "ELECTRONIC", "DEFENCE", "DEFENSE", "EQUIPMENT", "MACHINE", "BEARING")):
        return "Capital Goods & Defense", "Capital Goods", "Small Cap", False

    return "Diversified & Others", "Diversified", "Small Cap", False
