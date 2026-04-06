const express = require('express');
const axios = require('axios');
const { OpenAI } = require('openai');
const NodeCache = require('node-cache');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// Cache for 30 minutes
const cache = new NodeCache({ stdTTL: 1800 });

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const NEWS_API_KEY = process.env.NEWS_API_KEY;
const CATEGORIES = ['business', 'technology', 'health', 'science', 'sports', 'entertainment'];

// Get news by category
app.get('/api/news', async (req, res) => {
  try {
    const { category = 'technology', limit = 10 } = req.query;
    const cacheKey = `news:${category}`;

    // Check cache
    const cachedNews = cache.get(cacheKey);
    if (cachedNews) {
      return res.json(cachedNews);
    }

    // Fetch from NewsAPI
    const response = await axios.get('https://newsapi.org/v2/top-headlines', {
      params: {
        category,
        apiKey: NEWS_API_KEY,
        pageSize: limit,
        sortBy: 'publishedAt'
      }
    });

    const articles = response.data.articles || [];

    // Generate summaries using AI
    const articlesWithSummaries = await Promise.all(
      articles.map(async (article) => {
        try {
          const summary = await generateSummary(article.content || article.description);
          return {
            ...article,
            summary,
            category
          };
        } catch {
          return {
            ...article,
            summary: article.description,
            category
          };
        }
      })
    );

    // Cache the results
    cache.set(cacheKey, articlesWithSummaries);
    res.json(articlesWithSummaries);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Generate AI summary
async function generateSummary(text) {
  try {
    if (!text || text.length < 50) return text;

    const response = await openai.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages: [
        {
          role: 'user',
          content: `Summarize this news in 2-3 sentences:\n\n${text}`
        }
      ],
      max_tokens: 100,
      temperature: 0.5
    });

    return response.choices[0].message.content;
  } catch (err) {
    return text.substring(0, 150) + '...';
  }
}

// Get all categories
app.get('/api/categories', (req, res) => {
  res.json({
    categories: CATEGORIES,
    total: CATEGORIES.length
  });
});

// Search news
app.get('/api/search', async (req, res) => {
  try {
    const { q, limit = 10 } = req.query;
    const cacheKey = `search:${q}`;

    const cachedResults = cache.get(cacheKey);
    if (cachedResults) {
      return res.json(cachedResults);
    }

    const response = await axios.get('https://newsapi.org/v2/everything', {
      params: {
        q,
        apiKey: NEWS_API_KEY,
        pageSize: limit,
        sortBy: 'publishedAt'
      }
    });

    const articles = response.data.articles || [];

    const articlesWithSummaries = await Promise.all(
      articles.map(async (article) => {
        try {
          const summary = await generateSummary(article.content || article.description);
          return { ...article, summary };
        } catch {
          return { ...article, summary: article.description };
        }
      })
    );

    cache.set(cacheKey, articlesWithSummaries);
    res.json(articlesWithSummaries);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Trending news
app.get('/api/trending', async (req, res) => {
  try {
    const allNews = [];

    for (const category of CATEGORIES.slice(0, 3)) {
      const cacheKey = `news:${category}`;
      let news = cache.get(cacheKey);

      if (!news) {
        const response = await axios.get('https://newsapi.org/v2/top-headlines', {
          params: {
            category,
            apiKey: NEWS_API_KEY,
            pageSize: 5
          }
        });
        news = response.data.articles || [];
      }

      allNews.push(...news);
    }

    res.json(allNews.slice(0, 15));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(5000, () => {
  console.log('✅ AI News Aggregator running on :5000');
});
