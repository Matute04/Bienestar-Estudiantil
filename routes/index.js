const express = require('express');
const path = require('path');
const router = express.Router();

router.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, '../public/login.html'));
});

router.get('/login', (_req, res) => {
  res.sendFile(path.join(__dirname, '../public/login.html'));
});

router.get('/register', (_req, res) => {
  res.sendFile(path.join(__dirname, '../public/register.html'));
});

module.exports = router;
