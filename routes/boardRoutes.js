// express module 불러오기 + 이미지 업로드 기능 추가
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const crypto = require('crypto');
// 라우터 생성
const router = express.Router();
// 추가 기능======>  이미지 업로드 설정
const uploadDir = path.join(__dirname, '../public/uploads');
// 이미지 저장 폴더가 없으면 자동 생성
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}
// 이미지 파일 저장 방식
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const filename = Date.now() + '-' + crypto.randomBytes(8).toString('hex') + ext;
        cb(null, filename);
    }
});
// 이미지 업로드 제한
const upload = multer({
    storage: storage,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            'image/jpeg',
            'image/png',
            'image/gif',
            'image/webp'
        ];

        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('JPG, PNG, GIF, WEBP 형식의 이미지만 업로드할 수 있습니다.'));
        }
    }
});
// 라우팅 설정
router.route('/write')
.get((req, res) => {
    res.render('write');
})
.post((req, res, next) => {
    // 추가 기능====> 이미지 업로드 처리
    upload.single('image')(req, res, (err) => {
        if (err) {
            if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).send('이미지는 5MB 이하만 업로드할 수 있습니다.');
            }
            return res.status(400).send(err.message);
        }
        next();
    });
}, async(req, res) => {
    // post data 열기
    const userid = req.session.userid;
    const { title, content } = req.body;
    // 추가 기능====> 업로드 이미지 경로 저장
    const imagePath = req.file ? '/uploads/' + req.file.filename : null;
    if (!userid || !title || !content) {
        if (req.file) fs.unlink(req.file.path, () => {});
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    // mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 등록
    try {
        //추가 기능=====> 이미지 컬럼 포함 및 SQL 파라미터 바인딩
        let sql = `
            INSERT INTO board
            (userid, title, content, hit, reg_date, reg_ip, image)
            VALUES (?, ?, ?, 0, NOW(), '', ?)
        `;
        let [results] = await dbConn.query(sql, [
            userid,
            title,
            content,
            imagePath
        ]);
        console.log('글 등록 성공:', results);
        return res.render('write_res', { error: false });
    } catch (err) {
        console.error('쿼리 실행 오류:', err);
        //추가 기능====> DB 저장 실패 시 업로드 파일 삭제
        if (req.file) fs.unlink(req.file.path, () => {});
        return res.status(400).send('쿼리 실행 오류');
    }
});
// 글 목록 및 검색 ====> 추가 기능 코드 수정
router.route('/list{/*page}')
.get(async (req, res)=>{
    //페이지 번호----->추가 기능
    let page = Number(req.params.page) || 0;
    //검색 조건 전달받기 -----> 추가 기능
    let searchType = req.query.searchType || 'title';
    let keyword = (req.query.keyword || '').trim();
    // 기능 추가=====> 게시글 정렬 기준 전달받기
    let sort = req.query.sort || 'latest';
    // 허용된 정렬 기준인지 확인
    if (!['latest', 'oldest', 'views', 'likes'].includes(sort)) {
        sort = 'latest';
    }
    //허용된 검색 유형인지 확인 ------> 추가 기능
    if (!['title', 'userid', 'titleContent'].includes(searchType)) {
        searchType = 'title';
    }
    let pageCount = 5;
    let totalCount = 0;
    let totalPage = 0;
    let offset = 0;
    let dbConn = require('../db/dbConnect');
    // 추가 기능 ====> 정렬 SQL 변수
    let orderSql = '';
    //검색 조건에 따른 WHERE 절 생성 ---------> 추가 기능
    let whereSql = '';
    let searchParams = [];
    if (keyword) {
        if (searchType === 'title') {
            whereSql = ' WHERE title LIKE ?';
            searchParams.push(`%${keyword}%`);
        }
        else if (searchType === 'userid') {
            whereSql = ' WHERE userid LIKE ?';
            searchParams.push(`%${keyword}%`);
        }
        else if (searchType === 'titleContent') {
            whereSql = ' WHERE (title LIKE ? OR content LIKE ?)';
            searchParams.push(`%${keyword}%`, `%${keyword}%`);
        }
    }
    try {
        //검색 조건을 적용한 전체 게시글 수 조회----> 추가 기능
        let countSql = `SELECT COUNT(*) AS cnt FROM board${whereSql}`;
        let [results] = await dbConn.query(countSql, searchParams);
        totalCount = Number(results[0].cnt);
        totalPage = Math.ceil(totalCount / pageCount);
        // 페이지 범위 확인
        if (page < 0) page = 0;
        if (totalPage === 0) {
            page = 0;
        }
        else if (page >= totalPage) {
            page = totalPage - 1;
        }
        offset = page * pageCount;
        // 추가 기능 ===> 정렬 기준에 따른 SQL 설정
        if (sort === 'latest') {
            orderSql = 'ORDER BY reg_date DESC, idx DESC';
        }
        else if (sort === 'oldest') {
            orderSql = 'ORDER BY reg_date ASC, idx ASC';
        }
        else if (sort === 'views') {
            orderSql = 'ORDER BY hit DESC, idx DESC';
        }
        else if (sort === 'likes') {
            orderSql = `
                ORDER BY (
                    SELECT COUNT(*)
                    FROM reactions
                    WHERE reactions.target_type = 'board'
                    AND reactions.target_idx = board.idx
                    AND reactions.reaction_type = 'like'
                ) DESC, idx DESC
            `;
        }
    } catch(err) {
        console.error('전체 글수 조회 오류:', err);
        return res.status(400).send('전체 글 수 조회 오류');
    }
    try {
        //검색 조건과 페이지를 적용한 게시글 조회-----> 추가 기능
        let listSql = `
            SELECT idx, userid, title, reg_date, hit
            FROM board
            ${whereSql}
            ${orderSql}
            LIMIT ?, ?
        `;
        let [rows] = await dbConn.query(
            listSql,
            [...searchParams, offset, pageCount]
        );
        return res.render('list', {
            rows: rows,
            page: page,
            totalPage: totalPage,
            searchType: searchType,
            keyword: keyword,
            sort: sort
        });
    } catch(err) {
        console.error(`${page} 페이지 글 목록 조회 오류:`, err);
        return res.status(400).send('게시판 목록 조회 오류');
    }
});
//글 보기
router.route('/view/:idx')
.get(async (req, res)=>{
    let idx = req.params.idx;
    // 글 보기 진입 전 목록 페이지 번호 기억-----과제 요구사항
    let page = Number(req.query.page) || 0;
    // 추가 기능 =====> 검색 조건 전달받기
    let searchType = req.query.searchType || 'title';
    let keyword = (req.query.keyword || '').trim();
    // 추가 기능 ===========> 정렬 조건 전달받기
    let sort = req.query.sort || 'latest';
    if (!['latest', 'oldest', 'views', 'likes'].includes(sort)) {
        sort = 'latest';
    }
    //db 연결
    let dbConn = require('../db/dbConnect');

    function nl2br(str){
        if( typeof str !== 'string') return str;
        return str.replace(/\n/g, '<br>');
    }

    try{
        //추가 기능======> 댓글 SQL 파라미터 바인딩
        let sql = `select * from board where idx = ?`;
        let [rows] = await dbConn.query(sql, [idx]);
        if( rows.length == 0 ) return res.status(400).send('글이 존재하지 않습니다.');
        // 작성자 본인이 아닌 경우 조회수 1 증가-------> 과제 요구사항
        if (rows[0].userid !== req.session.userid) {
            let hitSql = `update board set hit = hit + 1 where idx = ?`;
            await dbConn.query(hitSql, [idx]);
            // 증가된 조회수 반영
            rows[0].hit = Number(rows[0].hit) + 1;
        }
        //--------> 과제 요구사항
        
        // 추가 기능 =======>해당 게시글의 댓글 조회
        
        // [과제 추가] 게시글 좋아요·싫어요 개수 조회
        let boardReactionSql = `
            SELECT
                COUNT(CASE WHEN reaction_type = 'like' THEN 1 END) AS likeCount,
                COUNT(CASE WHEN reaction_type = 'dislike' THEN 1 END) AS dislikeCount
            FROM reactions
            WHERE target_type = 'board' AND target_idx = ?
        `;
        let [boardReactionRows] = await dbConn.query(boardReactionSql, [idx]);

        // [과제 추가] 현재 로그인 사용자의 게시글 반응 조회
        let myBoardReactionSql = `
            SELECT reaction_type
            FROM reactions
            WHERE target_type = 'board'
              AND target_idx = ?
              AND userid = ?
        `;
        let [myBoardReactionRows] = await dbConn.query(
            myBoardReactionSql,
            [idx, req.session.userid]
        );

        //기능 추가 =====> 댓글별 좋아요·싫어요 개수 및 내 반응 조회
        let commentSql = `
            SELECT
                c.idx,
                c.userid,
                c.content,
                c.reg_date,
                (
                    SELECT COUNT(*)
                    FROM reactions r
                    WHERE r.target_type = 'comment'
                      AND r.target_idx = c.idx
                      AND r.reaction_type = 'like'
                ) AS likeCount,
                (
                    SELECT COUNT(*)
                    FROM reactions r
                    WHERE r.target_type = 'comment'
                      AND r.target_idx = c.idx
                      AND r.reaction_type = 'dislike'
                ) AS dislikeCount,
                (
                    SELECT r.reaction_type
                    FROM reactions r
                    WHERE r.target_type = 'comment'
                      AND r.target_idx = c.idx
                      AND r.userid = ?
                ) AS myReaction
            FROM comments c
            WHERE c.board_idx = ?
            ORDER BY c.idx ASC
        `;
        let [commentRows] = await dbConn.query(
            commentSql,
            [req.session.userid, idx]
        );

        //줄바꿈 처리
        rows[0].content = nl2br(rows[0].content);
        // 글보기 화면에 목록 페이지 번호 전달

        //로그인 사용자 ID를 상세보기 화면에 전달----->과제 요구사항 수정
        //추가 기능===> 게시글,댓글+반응 정보 표시
        return res.render('view', {
            row: rows[0],
            page: page,
            userid: req.session.userid,
            searchType: searchType,
            keyword: keyword,
            sort: sort,
            comments: commentRows,
            boardLikeCount: boardReactionRows[0].likeCount,
            boardDislikeCount: boardReactionRows[0].dislikeCount,
            boardMyReaction: myBoardReactionRows.length > 0
                ? myBoardReactionRows[0].reaction_type
                : null
        });
    } catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류:');
    }
});
// 추가 기능====> 댓글 등록
router.route('/comment/:idx')
.post(async (req, res) => {
    let boardIdx = req.params.idx;
    let userid = req.session.userid;
    let content = (req.body.content || '').trim();
    const dbConn = require('../db/dbConnect');
    if (!content) {
        return res.status(400).send('댓글 내용을 입력해주세요.');
    }
    try {
        // 댓글을 작성할 게시글이 존재하는지 확인
        let checkSql = `SELECT idx FROM board WHERE idx = ?`;
        let [rows] = await dbConn.query(checkSql, [boardIdx]);
        if (rows.length === 0) {
            return res.status(404).send('게시글이 존재하지 않습니다.');
        }
        // 댓글 등록
        let sql = `
            INSERT INTO comments (board_idx, userid, content)
            VALUES (?, ?, ?)
        `;
        await dbConn.query(sql, [boardIdx, userid, content]);
        return res.redirect(`/board/view/${boardIdx}`);
    } catch(err) {
        console.error('댓글 등록 오류:', err);
        return res.status(400).send('댓글 등록 중 오류가 발생했습니다.');
    }
});
//추가 기능 ======> 댓글 삭제
router.route('/comment/delete/:commentIdx')
.post(async (req, res) => {
    let commentIdx = req.params.commentIdx;
    let userid = req.session.userid;
    const dbConn = require('../db/dbConnect');
    try {
        // 삭제할 댓글의 작성자와 게시글 번호 확인
        let checkSql = `
            SELECT board_idx, userid
            FROM comments
            WHERE idx = ?
        `;
        let [rows] = await dbConn.query(checkSql, [commentIdx]);
        if (rows.length === 0) {
            return res.status(404).send('댓글이 존재하지 않습니다.');
        }
        // 댓글 작성자 본인 여부 확인
        if (rows[0].userid !== userid) {
            return res.status(403).send('댓글 작성자만 삭제할 수 있습니다.');
        }
        // 작성자 본인인 경우에만 삭제
        let deleteSql = `DELETE FROM comments WHERE idx = ?`;
        await dbConn.query(deleteSql, [commentIdx]);
        return res.redirect(`/board/view/${rows[0].board_idx}`);
    } catch(err) {
        console.error('댓글 삭제 오류:', err);
        return res.status(400).send('댓글 삭제 중 오류가 발생했습니다.');
    }
});
// 추가 기능=====> 게시글 및 댓글 좋아요·싫어요 처리
router.route('/reaction/:targetType/:targetIdx/:reactionType')
.post(async (req, res) => {
    let targetType = req.params.targetType;
    let targetIdx = req.params.targetIdx;
    let reactionType = req.params.reactionType;
    let userid = req.session.userid;
    const dbConn = require('../db/dbConnect');
    let conn;
    // 허용된 대상 및 반응 종류인지 확인
    if (!['board', 'comment'].includes(targetType)) {
        return res.status(400).send('잘못된 반응 대상입니다.');
    }
    if (!['like', 'dislike'].includes(reactionType)) {
        return res.status(400).send('잘못된 반응 종류입니다.');
    }
    try {
        conn = await dbConn.getConnection();
        await conn.beginTransaction();
        let boardIdx;
        // 반응 대상 게시글 또는 댓글 존재 여부 확인
        if (targetType === 'board') {
            let [rows] = await conn.query(
                'SELECT idx FROM board WHERE idx = ?',
                [targetIdx]
            );
            if (rows.length === 0) {
                await conn.rollback();
                return res.status(404).send('게시글이 존재하지 않습니다.');
            }
            boardIdx = rows[0].idx;
        } else {
            let [rows] = await conn.query(
                'SELECT board_idx FROM comments WHERE idx = ?',
                [targetIdx]
            );
            if (rows.length === 0) {
                await conn.rollback();
                return res.status(404).send('댓글이 존재하지 않습니다.');
            }
            boardIdx = rows[0].board_idx;
        }
        // 현재 사용자의 기존 반응 확인
        let checkSql = `
            SELECT idx, reaction_type
            FROM reactions
            WHERE target_type = ?
              AND target_idx = ?
              AND userid = ?
            FOR UPDATE
        `;
        let [existingRows] = await conn.query(
            checkSql,
            [targetType, targetIdx, userid]
        );
        if (existingRows.length > 0) {

            // 같은 버튼을 다시 누르면 반응 취소
            if (existingRows[0].reaction_type === reactionType) {
                await conn.query(
                    'DELETE FROM reactions WHERE idx = ?',
                    [existingRows[0].idx]
                );
            } else {
                // 반대 버튼을 누르면 기존 반응 변경
                await conn.query(
                    'UPDATE reactions SET reaction_type = ? WHERE idx = ?',
                    [reactionType, existingRows[0].idx]
                );
            }
        } else {
            // 기존 반응이 없으면 새로 등록
            await conn.query(
                `INSERT INTO reactions
                    (target_type, target_idx, userid, reaction_type)
                 VALUES (?, ?, ?, ?)`,
                [targetType, targetIdx, userid, reactionType]
            );
        }
        await conn.commit();
        // 반응 처리 후 원래 게시글 상세보기로 이동
        return res.redirect(`/board/view/${boardIdx}`);
    } catch(err) {
        if (conn) {
            await conn.rollback();
        }
        console.error('좋아요·싫어요 처리 오류:', err);
        return res.status(500).send('반응 처리 중 오류가 발생했습니다.');
    } finally {
        if (conn) {
            conn.release();
        }
    }
});
//글 수정
router.route('/edit/:idx')
.get(async (req,res)=>{
    let idx = req.params.idx;
    //db 연결
    let dbConn = require('../db/dbConnect');

    try{
        let sql = `select * from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);
        if( rows.length == 0 ) return res.status(400).send('글이 존재하지 않습니다.');
        
        //게시글 작성자 본인 여부 확인
        if(rows[0].userid !== req.session.userid) {
            return res.status(403).send('게시글 작성자만 수정할 수 있습니다.');
        }
        return res.render('edit', { row: rows[0] });
        //과제 요구사항
    } catch(err) {
        console.error(`${idx} 글번호 조회 오류:`, err);
        return res.status(400).send('글 조회 오류:');
    }
})
.post(async (req,res)=>{
    //글 번호 파라미터
    let idx = req.params.idx;
    // post data 열기

    //수정할 제목과 내용만 전달받음----------> 과제 요구사항 수정
    const {title, content} = req.body;
    if( !title || !content ) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    // 로그인 세션에서 사용자 ID 가져오기
    const loginUserid = req.session.userid;// 과제 요구사항 수정

    // mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    try{
        // 실제 게시글 작성자 조회------->과제 요구사항 수정
        let checkSql = `select userid from board where idx = ?`;
        let [rows] = await dbConn.query(checkSql, [idx]);
        if(rows.length == 0) {
            return res.status(404).send('글이 존재하지 않습니다.');
        }
        //게시글 작성자 본인 여부 확인------->과제 요구사항 수정
        if(rows[0].userid !== loginUserid) {
            return res.status(403).send('게시글 작성자만 수정할 수 있습니다.');
        }
        //작성자 본인인 경우에만 게시글 수정-------> 과제 요구사항 수정
        let sql = `update board set title = ?, content = ? where idx = ?`;
        let [results] = await dbConn.query(sql, [title, content, idx]);
        return res.render('edit_res', {error:false});
    }catch(err){
        console.error('업데이트 쿼리 실행 오류:',err);
        return res.render('edit_res', {error:true});
    }
});

//글 삭제
router.route('/del/:idx')
.get(async (req, res)=>{
    let idx = req.params.idx;

    // mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');

    try{
        //삭제할 게시글 조회------->과제 요구사항 수정
        let sql = `select * from board where idx = ?`;
        let [rows] = await dbConn.query(sql, [idx]);
        if(rows.length == 0) {
            return res.status(404).send('글이 존재하지 않습니다.');
        }
        //게시글 작성자 본인 여부 확인------->과제 요구사항 수정
        if(rows[0].userid !== req.session.userid) {
            return res.status(403).send('게시글 작성자만 삭제할 수 있습니다.');
        }
        return res.render('del');
    }catch(err){
        console.error('삭제할 게시글 조회 오류:', err);
        return res.status(400).send('글 조회 오류');
    }
})
.post(async (req, res)=>{
    let idx = req.params.idx;
    //로그인 세션에서 사용자 ID 가져오기------->과제 요구사항 수정
    const loginUserid = req.session.userid;
    // mysql 모듈 불러오기
    const dbConn = require('../db/dbConnect');
    // 글 삭제
    try{
        //실제 게시글 작성자 조회----->과제 요구사항 수정
        let checkSql = `select userid from board where idx = ?`;
        let [rows] = await dbConn.query(checkSql, [idx]);
        if(rows.length == 0) {
            return res.status(404).send('글이 존재하지 않습니다.');
        }
        //게시글 작성자 본인 여부 확인------->과제 요구사항 수정
        if(rows[0].userid !== loginUserid) {
            return res.status(403).send('게시글 작성자만 삭제할 수 있습니다.');
        }
        //작성자 본인인 경우에만 게시글 삭제-------> 과제 요구사항 수정
        let sql = `delete from board where idx = ?`;
        let [results] = await dbConn.query(sql, [idx]);
        return res.render('del_res', {error:false});
    }catch(err){
        console.error('게시글 삭제 오류:',err);
        return res.render('del_res', {error:true});
    }
});

module.exports = router;