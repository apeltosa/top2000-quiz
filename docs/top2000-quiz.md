# TOP2000 quiz

## overview
I want to create a mobile friendly NPO TOP2000 quiz web app. The purpose is to host a casual real-time trivia quiz among the family and friends living in different locations and time-zones. The list of the songs, playing times (in The Netherlands time-zone), trivia questions and answer with the difficulty levels and located here /Users/anttipeltosaari/code/top2000-app/docs/TOP 2000 list - 2026 - NPO_Radio2_Top2000_2026_Schedule.csv. I want to host the app in cloudflare and have D1 as the database. The app would first ask for a name to identify the player. This would be stored in the browser for session persisence. The app would also host a leaderboard which would show the ranked players sorted by the highest amount of correct answers. Correct answer for an easy question would bring 1 point, medium 2 points, hard 3 points.

## quiz
The quiz itself would be real-time so that it would show the question of the song that is currently playing in the live radio according to the playing times in the source data. The user would be able to give the answer to the question as long as the song is playing until the next question is displayed. The answer qualification would be allowing so that answer is deemed correct even with typos or incompleteness (E.g. incorrectly spelled or missing words, first name instead of full name).

## style
The UI would be very creative and imaginative in decorative art nouveau style. There would be an easy and intuitive way to switch between the current question and leaderboard views. The correct answers would be celebrated with an animation and the amount of points received.