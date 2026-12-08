// function receiveConfession(message) {
//   console.log("New confession:", message);
// }

// module.exports = receiveConfession;




function receiveConfession(message) {
  console.log("New confession:", message);
}

function approveConfession(message) {
  console.log("Approved:", message);
}

module.exports = {
  receiveConfession,
  approveConfession,
};