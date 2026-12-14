// 환경변수 불러오기
require('dotenv').config();
// express 모듈
const express = require('express');
// path 모듈
const path = require('path');
//crypto 모듈
const crypto = require('crypto');

// 서버 생성
const app = express();
//포트 설정
const PORT = Number(process.env.PORT) || 3000;

//myWebBoard 루트 라우트 위치 변경

// 뷰 엔진 설정
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 정적 파일 서비스 설정
app.use(express.static(path.join(__dirname, 'public')));

// 바디파서
app.use(express.json()); // application/json 파싱
app.use(express.urlencoded({ extended: true })); // application/x-www-form-urlencoded 파싱 

// 세션 설정
const session = require('express-session');
app.use( session({
    secret: crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: true,
    cookie : {maxAge: 1000*60*60*24}
}));
// [임시 진단] 요청 도착 여부 확인
app.use((req, res, next) => {
    console.log('요청 도착:', req.method, req.url);
    next();
});
// myWeBoard 삭제 후 로그인 메인 페이지----과제 요구사항
app.get('/', (req, res) => {
    
    if(req.session.userid) {
        return res.redirect('/board/list');
    }
    return res.redirect('/users/login');
});

// 게시판 로그인 확인-----과제 요구사항
app.use('/board', (req, res, next) => {
    if(!req.session.userid) {
        return res.redirect('/users/login');
    }
    next();
});

//라우터 미들웨어 등록
app.use('/users', require('./routes/userRoutes'));
app.use('/board', require('./routes/boardRoutes'));

//서버 실행
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT}`);
});